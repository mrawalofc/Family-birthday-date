import React, { useState, useEffect, useRef } from 'react';
import { 
  collection, 
  addDoc, 
  query, 
  orderBy, 
  limit, 
  onSnapshot, 
  serverTimestamp, 
  setDoc, 
  doc, 
  Timestamp,
  deleteDoc,
  getDocs,
  updateDoc
} from 'firebase/firestore';
import { onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { db, auth } from '../lib/firebase';
import { motion, AnimatePresence } from 'motion/react';
import { Send, User, MessageSquare, Loader2, Smile, Bell, BellOff, Smartphone, LogIn, LogOut, Trash2, Volume2, VolumeX, X, Edit2, Check, Heart } from 'lucide-react';
import { sounds } from '../lib/sounds';

const ADMIN_EMAILS = ['mrawalyt74@gmail.com', 'mimrawalyt74@gmail.com'];
const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

const isAdminEmail = (email: string | null | undefined) => {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase());
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface ChatMessage {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  senderPhoto?: string;
  timestamp: Timestamp;
  reactions?: Record<string, string[]>; // emoji -> list of userIds
}

interface TypingUser {
  id: string;
  userName: string;
  isTyping: boolean;
}

interface UserPresence {
  id: string;
  isOnline: boolean;
  lastSeen: Timestamp;
  userName: string;
  photoURL?: string;
}

export const Chat: React.FC<{ lang: 'bn' | 'en' }> = ({ lang }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [user, setUser] = useState<any>(null);
  const [userName, setUserName] = useState('');
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [presenceUsers, setPresenceUsers] = useState<UserPresence[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [isMuted, setIsMuted] = useState(!sounds.isEnabled());
  const [lastNotification, setLastNotification] = useState<{ name: string, text: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [reactionPickerId, setReactionPickerId] = useState<string | null>(null);
  const isAdmin = user && isAdminEmail(user.email);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isFirstLoad = useRef(true);

  const holdTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handlePointerDown = (msgId: string) => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      if (!editingId) {
        setConfirmDeleteId(msgId);
        if (window.navigator.vibrate) window.navigator.vibrate(50);
      }
    }, 600);
  };

  const handlePointerUp = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
  };

  const t = {
    bn: {
      title: "লাইভ চ্যাটরুম",
      placeholder: "আপনার বার্তা লিখুন...",
      typing: "টাইপ করছেন...",
      joinAs: "নাম সেট করুন:",
      send: "পাঠান",
      welcome: "আমাদের চ্যাটে আপনাকে স্বাগতম! আপনার অনুভূতি শেয়ার করুন সবার সাথে।",
      smsAlert: "নতুন মেসেজ এসেছে",
      enableNotify: "নোটিফিকেশন",
      loginTitle: "চ্যাট রুমে প্রবেশ করুন",
      loginSub: "সবার সাথে কথা বলতে গুগল দিয়ে লগইন করুন",
      googleBtn: "গুগল দিয়ে লগইন",
      logging: "কাজ চলছে...",
      deleteConfirm: "মুছে ফেলতে চান?",
      yes: "হ্যাঁ",
      cancel: "না",
      edited: "(সম্পাদিত)"
    },
    en: {
      title: "Live Chatroom",
      placeholder: "Type your message...",
      typing: "is typing...",
      joinAs: "Chat as:",
      send: "Send",
      welcome: "Welcome to our live chat! Share your feelings with everyone instantly.",
      smsAlert: "NEW SMS UPDATE",
      enableNotify: "Notify Me",
      loginTitle: "Join the Chatroom",
      loginSub: "Sign in with Google to start chatting with others instantly.",
      googleBtn: "Sign in with Google",
      logging: "Logging in...",
      deleteConfirm: "Delete message?",
      yes: "Yes",
      cancel: "Cancel",
      edited: "(edited)"
    }
  };

  const l = t[lang];

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "granted") {
      setNotificationsEnabled(true);
    }

    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setAuthLoading(false);
      if (u) {
        setUser(u);
        const storedName = localStorage.getItem('chat_username') || u.displayName || `User_${u.uid.slice(0, 4)}`;
        setUserName(storedName);
        setAuthError(null);
      } else {
        setUser(null);
      }
    });

    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!user) return;

    const messagesQuery = query(
      collection(db, 'chat_messages'),
      orderBy('timestamp', 'asc'),
      limit(50)
    );

    const unsubMessages = onSnapshot(messagesQuery, (snapshot) => {
      const msgs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ChatMessage));
      
      if (!isFirstLoad.current && msgs.length > 0) {
        const lastMsg = msgs[msgs.length - 1];
        if (lastMsg.senderId !== auth.currentUser?.uid) {
          triggerNotification(lastMsg.senderName, lastMsg.text);
        }
      }
      
      setMessages(msgs);
      isFirstLoad.current = false;
      setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }, (err) => {
      if (auth.currentUser) handleFirestoreError(err, OperationType.LIST, 'chat_messages');
    });

    const typingQuery = collection(db, 'typing_status');
    const unsubTyping = onSnapshot(typingQuery, (snapshot) => {
      const now = Date.now();
      const users = snapshot.docs
        .map(d => {
          const data = d.data();
          const lastUpdated = data.lastUpdated?.toDate?.()?.getTime?.() || 0;
          return { id: d.id, ...data, lastUpdatedTime: lastUpdated } as TypingUser & { lastUpdatedTime: number };
        })
        .filter(u => {
          const isRecent = (now - u.lastUpdatedTime) < 10000;
          return u.isTyping && u.id !== user.uid && isRecent;
        });
      setTypingUsers(users);
    }, (err) => {
      if (auth.currentUser) handleFirestoreError(err, OperationType.LIST, 'typing_status');
    });

    const presenceQuery = collection(db, 'user_presence');
    const unsubPresence = onSnapshot(presenceQuery, (snapshot) => {
      const users = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as UserPresence));
      setPresenceUsers(users);
    }, (err) => {
      if (auth.currentUser) handleFirestoreError(err, OperationType.LIST, 'user_presence');
    });

    const updatePresence = async (online: boolean) => {
      if (!auth.currentUser) return;
      try {
        await setDoc(doc(db, 'user_presence', auth.currentUser.uid), {
          isOnline: online,
          lastSeen: serverTimestamp(),
          userName: userName,
          photoURL: auth.currentUser.photoURL || null
        }, { merge: true });
      } catch (err) {}
    };

    updatePresence(true);

    const handleUnload = () => {
      updateTypingStatus(false);
      updatePresence(false);
    };
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      unsubMessages();
      unsubTyping();
      unsubPresence();
      window.removeEventListener('beforeunload', handleUnload);
      updateTypingStatus(false);
      updatePresence(false);
    };
  }, [user, userName]);

  const handleGoogleLogin = async () => {
    sounds.play('click');
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      if (err.code === 'auth/unauthorized-domain') {
        const domain = window.location.hostname;
        setAuthError(lang === 'bn' 
          ? `এই ডোমেইনটি (${domain}) Firebase এ অনুমোদিত নয়। অনুগ্রহ করে Firebase কনসোলে গিয়ে 'Authorized Domains' লিস্টে এটি যোগ করুন।` 
          : `This domain (${domain}) is not authorized in Firebase. Please add it to your Firebase Console under Authentication > Settings > Authorized Domains.`);
      } else if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        setAuthError(lang === 'bn' ? 'লগইন উইন্ডোটি বন্ধ করা হয়েছে। আবার চেষ্টা করুন।' : 'Login window was closed. Please try again.');
      } else {
        setAuthError(err.message);
      }
    }
  };

  const updateTypingStatus = async (typing: boolean) => {
    if (!auth.currentUser) return;
    try {
      await setDoc(doc(db, 'typing_status', auth.currentUser.uid), {
        isTyping: typing,
        userName: userName,
        lastUpdated: serverTimestamp()
      }, { merge: true });
    } catch (err) {}
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (!isTyping) {
      setIsTyping(true);
      updateTypingStatus(true);
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      updateTypingStatus(false);
    }, 3000);
  };

  const COMMON_EMOJIS = ["❤️", "✨", "😂", "🥰", "😍", "😭", "😊", "🔥", "👌", "🙏", "👍", "🙌", "🎂", "🎉", "🎈", "💖", "💙", "🌸", "🌹", "☀️", "🌙", "⭐", "🌈", "🦋", "🦄", "🍦", "🍭", "🍫", "🍕", "🍔"];

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !user) return;

    const textToSend = inputText;
    setInputText('');
    setIsTyping(false);
    updateTypingStatus(false);
    setShowEmojiPicker(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    try {
      await addDoc(collection(db, 'chat_messages'), {
        text: textToSend,
        senderId: user.uid,
        senderName: userName,
        senderPhoto: user.photoURL || null,
        timestamp: serverTimestamp()
      });
      sounds.play('success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'chat_messages');
    }
  };

  const deleteMessage = async (msgId: string) => {
    try {
      await deleteDoc(doc(db, 'chat_messages', msgId));
      setConfirmDeleteId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'chat_messages');
    }
  };

  const handleStartEdit = (msg: ChatMessage) => {
    setEditingId(msg.id);
    setEditValue(msg.text);
  };

  const updateMessage = async (id: string) => {
    if (!editValue.trim() || editValue === messages.find(m => m.id === id)?.text) {
      setEditingId(null);
      return;
    }

    try {
      await updateDoc(doc(db, 'chat_messages', id), {
        text: editValue.trim(),
        edited: true
      });
      setEditingId(null);
      sounds.play('click');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_messages/${id}`);
    }
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    if (!user) return;
    
    const message = messages.find(m => m.id === messageId);
    if (!message) return;

    const reactions = { ...(message.reactions || {}) };
    const userIds = [...(reactions[emoji] || [])];
    const userIndex = userIds.indexOf(user.uid);

    if (userIndex > -1) {
      userIds.splice(userIndex, 1);
    } else {
      userIds.push(user.uid);
    }

    if (userIds.length === 0) {
      delete reactions[emoji];
    } else {
      reactions[emoji] = userIds;
    }

    try {
      await updateDoc(doc(db, 'chat_messages', messageId), { reactions });
      sounds.play('click');
      setReactionPickerId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_messages/${messageId}`);
    }
  };

  const clearAllMessages = async () => {
    if (!window.confirm(lang === 'bn' ? 'আপনি কি নিশ্চিত যে আপনি সমস্ত চ্যাট ডিলিট করতে চান?' : 'Are you sure you want to clear all chat?')) return;
    
    setIsClearingAll(true);
    try {
      // Fetch ALL messages to clear the entire collection
      const snapshot = await getDocs(collection(db, 'chat_messages'));
      const deletePromises = snapshot.docs.map(d => deleteDoc(d.ref));
      await Promise.all(deletePromises);
      sounds.play('success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'chat_messages');
    } finally {
      setIsClearingAll(false);
    }
  };

  const triggerNotification = (name: string, text: string) => {
    if (!isMuted) {
      sounds.play('notification');
    }
    if (notificationsEnabled && document.visibilityState === 'hidden') {
      new Notification(`Message from ${name}`, { body: text, icon: '/favicon.ico' });
    }
    setLastNotification({ name, text });
    setTimeout(() => setLastNotification(null), 5000);
  };

  const toggleNotifications = async () => {
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") {
      const permission = await Notification.requestPermission();
      if (permission === "granted") setNotificationsEnabled(true);
    } else {
      setNotificationsEnabled(!notificationsEnabled);
    }
  };

  const addEmoji = (emoji: string) => {
    setInputText(prev => prev + emoji);
    // Explicitly update typing status when emoji is added
    if (!isTyping) {
      setIsTyping(true);
      updateTypingStatus(true);
    }
  };

  if (authLoading && !user) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-white gap-4">
        <Loader2 className="animate-spin text-pink-500" size={40} />
        <p className="font-bold opacity-50">{l.logging}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md mx-auto mt-20 p-8 bg-white/5 backdrop-blur-3xl rounded-[40px] border border-white/10 text-center shadow-2xl"
      >
        <div className="w-20 h-20 bg-pink-500/20 rounded-3xl flex items-center justify-center mx-auto mb-6 text-pink-500">
          <MessageSquare size={40} />
        </div>
        <h2 className="text-3xl font-bold text-white mb-2 font-serif">{l.loginTitle}</h2>
        <p className="text-white/50 mb-8 text-sm leading-relaxed">{l.loginSub}</p>
        {authError && (
          <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 text-xs mb-6 text-left space-y-2">
            <p className="font-bold">{lang === 'bn' ? 'লগইন সমস্যা:' : 'Login Error:'}</p>
            <p>{authError}</p>
            <div className="pt-2 border-t border-red-500/20 mt-2">
              <p className="font-bold mb-1 underline">{lang === 'bn' ? 'কিভাবে সমাধান করবেন:' : 'How to fix:'}</p>
              <ul className="list-disc ml-4 space-y-1 opacity-80">
                <li>{lang === 'bn' ? 'Firebase Console এ যান' : 'Go to Firebase Console'}</li>
                <li>{lang === 'bn' ? 'Authentication > Settings > Authorized Domains এ যান' : 'Go to Authentication > Settings > Authorized Domains'}</li>
                <li>{lang === 'bn' ? 'বর্তমান ডোমেইনটি যোগ করুন' : 'Add the current domain to the list'}</li>
                <li>{lang === 'bn' ? 'GCP Console এ OAuth Consent Screen চেক করুন' : 'Check OAuth Consent Screen in GCP Console'}</li>
              </ul>
            </div>
          </div>
        )}
        <button onClick={handleGoogleLogin} className="w-full bg-white text-black py-4 rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-white/90 transition-all shadow-xl active:scale-95">
          <LogIn size={20} /> {l.googleBtn}
        </button>
      </motion.div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto py-10 px-4 md:px-0 relative">
      <AnimatePresence>
        {lastNotification && (
          <motion.div initial={{ y: -100, opacity: 0 }} animate={{ y: 20, opacity: 1 }} exit={{ y: -100, opacity: 0 }} className="fixed top-20 left-1/2 -translate-x-1/2 z-[1000] w-[90%] max-w-md pointer-events-none">
            <div className="bg-white/10 backdrop-blur-3xl border border-white/20 rounded-[30px] p-4 shadow-2xl flex items-center gap-4">
              <div className="w-12 h-12 bg-pink-500 rounded-2xl flex items-center justify-center shrink-0"><Smartphone className="text-white" /></div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] text-pink-400 font-black tracking-widest">{l.smsAlert}</p>
                <p className="text-white font-bold text-sm truncate">{lastNotification.name}</p>
                <p className="text-white/60 text-xs truncate">{lastNotification.text}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="bg-white/5 backdrop-blur-3xl rounded-[40px] border border-white/10 shadow-2xl flex flex-col h-[70vh] overflow-hidden">
        <div className="p-6 border-b border-white/10 bg-white/5 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-pink-500 rounded-2xl flex items-center justify-center shadow-lg shadow-pink-500/20"><MessageSquare className="text-white" /></div>
            <div>
              <h2 className="text-2xl font-bold text-white leading-tight">{l.title}</h2>
              <div className="flex items-center gap-2 overflow-x-auto max-w-[200px] no-scrollbar mt-1">
                {presenceUsers.filter(u => u.isOnline).slice(0, 5).map(u => (
                  <div key={u.id} className="relative shrink-0" title={`${u.userName} (Online)`}>
                    <div className="w-6 h-6 rounded-lg bg-white/5 border border-white/10 overflow-hidden">
                      {u.photoURL ? (
                        <img src={u.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[8px] font-bold text-white/40">{u.userName.charAt(0)}</div>
                      )}
                    </div>
                    <div className="absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full border border-black bg-green-500 animate-pulse" />
                  </div>
                ))}
                <p className="text-[10px] text-white/40 font-mono flex items-center gap-1 ml-1 whitespace-nowrap">
                  {presenceUsers.filter(u => u.isOnline).length} {lang === 'bn' ? 'অনলাইন' : 'Online'}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {isAdmin && (
              <button 
                onClick={clearAllMessages} 
                disabled={isClearingAll}
                className="p-3 text-red-400 hover:text-red-300 transition-all bg-red-500/10 rounded-2xl disabled:opacity-50"
                title={lang === 'bn' ? 'সব ডিলিট করুন' : 'Clear All'}
              >
                {isClearingAll ? <Loader2 size={20} className="animate-spin" /> : <Trash2 size={20} />}
              </button>
            )}
            <button 
              onClick={() => {
                const newMuted = !isMuted;
                setIsMuted(newMuted);
                sounds.setEnabled(!newMuted);
                sounds.play('click');
              }} 
              className={`p-3 rounded-2xl transition-all ${isMuted ? 'text-white/20 bg-white/5' : 'text-pink-500 bg-pink-500/10'}`}
              title={isMuted ? (lang === 'bn' ? 'সাউন্ড চালু করুন' : 'Unmute') : (lang === 'bn' ? 'সাউন্ড বন্ধ করুন' : 'Mute')}
            >
              {isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
            <button onClick={() => { sounds.play('click'); toggleNotifications(); }} className={`p-3 rounded-2xl transition-all ${notificationsEnabled ? 'text-pink-500 bg-pink-500/10' : 'text-white/20 bg-white/5'}`}>
              {notificationsEnabled ? <Bell size={20} /> : <BellOff size={20} />}
            </button>
            <button onClick={() => { sounds.play('error'); signOut(auth); }} className="p-3 text-white/40 hover:text-white transition-all"><LogOut size={20} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
          <div className="text-center py-10 opacity-30 italic text-sm">{l.welcome}</div>
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div 
                key={msg.id} 
                initial={{ 
                  opacity: 0, 
                  x: msg.senderId === user.uid ? 30 : -30,
                  scale: 0.7
                }} 
                animate={{ 
                  opacity: 1, 
                  x: 0,
                  scale: 1
                }} 
                transition={{
                  type: "spring",
                  damping: 15,
                  stiffness: 400,
                  mass: 0.8
                }}
                className={`flex items-end gap-2 ${msg.senderId === user.uid ? 'flex-row-reverse' : 'flex-row'}`}
              >
                {msg.senderId !== user.uid && (
                  <div className="w-8 h-8 rounded-full bg-white/10 overflow-hidden shrink-0 border border-white/10">
                    {msg.senderPhoto ? (
                      <img src={msg.senderPhoto} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-white/40">
                        {msg.senderName.charAt(0)}
                      </div>
                    )}
                  </div>
                )}
                <div className={`flex flex-col max-w-[80%] ${msg.senderId === user.uid ? 'items-end' : 'items-start'}`}>
                  {msg.senderId !== user.uid && (
                    <div className="flex items-center gap-1.5 mb-1 ml-1">
                      <span className="text-[10px] font-bold text-pink-400">{msg.senderName}</span>
                      {presenceUsers.find(p => p.id === msg.senderId)?.isOnline && (
                        <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                      )}
                    </div>
                  )}
                  <div className="relative group/msg">
                    {/* Swipe Background */}
                    {(msg.senderId === user.uid || isAdmin) && !editingId && (
                      <div className="absolute inset-y-0 right-0 w-20 flex items-center justify-end pr-4 text-red-500/40 pointer-events-none">
                        <Trash2 size={20} className="animate-pulse" />
                      </div>
                    )}

                    <motion.div 
                      drag={(msg.senderId === user.uid || isAdmin) && !editingId ? "x" : false}
                      dragConstraints={{ left: -100, right: 0 }}
                      dragElastic={0.1}
                      dragSnapToOrigin
                      onDragEnd={(_, info) => {
                        if (info.offset.x < -60) {
                          setConfirmDeleteId(msg.id);
                          if (window.navigator.vibrate) window.navigator.vibrate(50);
                        }
                      }}
                      onPointerDown={() => (msg.senderId === user.uid || isAdmin) && handlePointerDown(msg.id)}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      onPointerLeave={handlePointerUp}
                      className={`px-4 py-2.5 rounded-2xl text-sm shadow-md transition-all relative z-10 ${msg.senderId === user.uid ? 'bg-pink-500 text-white rounded-tr-none' : 'bg-white/10 text-white border border-white/10 rounded-tl-none hover:brightness-110'}`}
                    >
                      {editingId === msg.id ? (
                        <div className="flex flex-col gap-2 min-w-[200px]">
                          <textarea
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            className="w-full bg-white/10 border border-white/20 rounded-xl p-2 text-sm text-white focus:outline-none focus:border-pink-500 min-h-[60px] resize-none"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                updateMessage(msg.id);
                              }
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                          />
                          <div className="flex justify-end gap-2">
                            <button 
                              onClick={() => setEditingId(null)}
                              className="p-2 bg-white/5 hover:bg-white/10 rounded-lg text-white/40 transition-all active:scale-95"
                            >
                              <X size={14} />
                            </button>
                            <button 
                              onClick={() => updateMessage(msg.id)}
                              className="p-2 bg-pink-500 hover:bg-pink-600 rounded-lg text-white transition-all active:scale-95"
                            >
                              <Check size={14} />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div 
                          onClick={() => msg.senderId === user.uid && handleStartEdit(msg)}
                          className={`${msg.senderId === user.uid ? 'cursor-pointer hover:opacity-90' : ''}`}
                        >
                          {msg.text}
                        </div>
                      )}
                    </motion.div>
                    
                    {(msg.senderId === user.uid || isAdmin) && !editingId && (
                      <div className={`absolute ${msg.senderId === user.uid ? 'right-full' : 'left-full'} top-1/2 -translate-y-1/2 ${msg.senderId === user.uid ? 'mr-3' : 'ml-3'} ${confirmDeleteId === msg.id || reactionPickerId === msg.id ? 'opacity-100 z-50' : 'opacity-0 group-hover/msg:opacity-100 transition-opacity z-10'} flex items-center gap-1`}>
                        <AnimatePresence mode="wait">
                          {confirmDeleteId === msg.id ? (
                            <motion.div 
                              initial={{ scale: 0.8, opacity: 0, x: msg.senderId === user.uid ? 15 : -15 }}
                              animate={{ scale: 1, opacity: 1, x: 0 }}
                              exit={{ scale: 0.8, opacity: 0, x: msg.senderId === user.uid ? 15 : -15 }}
                              className="bg-black/95 backdrop-blur-2xl border border-white/20 rounded-full px-2 py-1 flex items-center gap-1 shadow-2xl ring-1 ring-white/10"
                            >
                              <span className="text-[10px] font-black text-white/40 px-2 uppercase tracking-tight whitespace-nowrap">
                                {l.deleteConfirm}
                              </span>
                              <div className="flex items-center gap-1 border-l border-white/10 pl-1">
                                <button 
                                  onClick={() => deleteMessage(msg.id)}
                                  className="p-1.5 bg-red-500 text-white hover:bg-red-600 rounded-full transition-all active:scale-90 shadow-lg shadow-red-500/30"
                                  title={l.yes}
                                >
                                  <Trash2 size={14} />
                                </button>
                                <button 
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="p-1.5 bg-white/10 text-white/60 hover:text-white hover:bg-white/20 rounded-full transition-all active:scale-90"
                                  title={l.cancel}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </motion.div>
                          ) : reactionPickerId === msg.id ? (
                            <motion.div
                              initial={{ scale: 0.8, opacity: 0, x: msg.senderId === user.uid ? 10 : -10 }}
                              animate={{ scale: 1, opacity: 1, x: 0 }}
                              exit={{ scale: 0.8, opacity: 0, x: msg.senderId === user.uid ? 10 : -10 }}
                              className="bg-black/90 backdrop-blur-3xl border border-white/20 rounded-[20px] p-2 flex items-center gap-1 shadow-2xl"
                            >
                              {REACTION_EMOJIS.map(emoji => (
                                <button
                                  key={emoji}
                                  onClick={() => toggleReaction(msg.id, emoji)}
                                  className="p-1.5 hover:bg-white/10 rounded-lg transition-all active:scale-125 text-lg"
                                >
                                  {emoji}
                                </button>
                              ))}
                              <X 
                                size={14} 
                                className="ml-1 cursor-pointer text-white/20 hover:text-white" 
                                onClick={() => setReactionPickerId(null)}
                              />
                            </motion.div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <motion.button 
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.8, opacity: 0 }}
                                onClick={() => setReactionPickerId(msg.id)}
                                className="p-2 text-white/30 hover:text-pink-400 transition-all rounded-full hover:bg-pink-500/20 backdrop-blur-sm border border-white/5 bg-white/5"
                              >
                                <Smile size={16} />
                              </motion.button>
                              <motion.button 
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.8, opacity: 0 }}
                                onClick={() => setConfirmDeleteId(msg.id)}
                                className="p-2 text-white/30 hover:text-red-400 transition-all rounded-full hover:bg-red-500/20 backdrop-blur-sm border border-white/5 bg-white/5"
                              >
                                <Trash2 size={16} />
                              </motion.button>
                              {msg.senderId === user.uid && (
                                <motion.button 
                                  initial={{ scale: 0.8, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.8, opacity: 0 }}
                                  onClick={() => handleStartEdit(msg)}
                                  className="p-2 text-white/30 hover:text-pink-400 transition-all rounded-full hover:bg-pink-500/20 backdrop-blur-sm border border-white/5 bg-white/5"
                                >
                                  <Edit2 size={16} />
                                </motion.button>
                              )}
                            </div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>

                  {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                    <div className={`flex flex-wrap gap-1 mt-1 ${msg.senderId === user.uid ? 'justify-end' : 'justify-start'}`}>
                      {(Object.entries(msg.reactions) as [string, string[]][]).map(([emoji, userIds]) => (
                        <button
                          key={emoji}
                          onClick={() => toggleReaction(msg.id, emoji)}
                          className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] border transition-all active:scale-90 ${userIds.includes(user.uid) ? 'bg-pink-500/20 border-pink-500/30 text-white' : 'bg-white/5 border-white/10 text-white/40'}`}
                        >
                          <span>{emoji}</span>
                          <span className="font-bold">{userIds.length}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className={`mt-1 flex items-center gap-1.5 ${msg.senderId === user.uid ? 'mr-1' : 'ml-1'}`}>
                    <span className="text-[9px] text-white/30">{msg.timestamp?.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    {(msg as any).edited && (
                      <span className="text-[8px] font-black text-pink-500/40 uppercase tracking-widest italic">{l.edited}</span>
                    )}
                  </div>
                </div>
                {msg.senderId === user.uid && (
                  <div className="w-8 h-8 rounded-full bg-pink-500/20 overflow-hidden shrink-0 border border-pink-500/20">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-pink-500">
                        {userName.charAt(0)}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
          <AnimatePresence>
            {typingUsers.length > 0 && (
              <motion.div 
                initial={{ opacity: 0, y: 5 }} 
                animate={{ opacity: 1, y: 0 }} 
                exit={{ opacity: 0, y: 5 }} 
                className="flex items-center gap-2 text-white/40 text-xs italic ml-2 px-3 py-1 bg-white/5 rounded-full w-fit"
              >
                <div className="flex gap-1">
                  <span className="w-1 h-1 bg-pink-500 rounded-full animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1 h-1 bg-pink-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1 h-1 bg-pink-500 rounded-full animate-bounce" />
                </div>
                {typingUsers.map(u => u.userName).join(', ')} {l.typing}
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={scrollRef} />
        </div>

        <div className="p-6 bg-white/5 border-t border-white/10 relative">
          <AnimatePresence>
            {showEmojiPicker && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.9 }}
                className="absolute bottom-full left-6 mb-4 p-4 bg-black/80 backdrop-blur-3xl border border-white/10 rounded-[30px] shadow-2xl z-50 w-72"
              >
                <div className="grid grid-cols-6 gap-2">
                  {COMMON_EMOJIS.map((emoji, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => addEmoji(emoji)}
                      className="text-2xl p-1 hover:bg-white/10 rounded-xl transition-colors active:scale-90"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={sendMessage} className="flex gap-3">
            <div className="flex-1 relative">
              <input 
                type="text" 
                value={inputText} 
                onChange={handleInputChange} 
                placeholder={l.placeholder} 
                className="w-full bg-black/30 border border-white/10 rounded-2xl py-4 pl-6 pr-14 text-white outline-none focus:ring-2 focus:ring-pink-500/50" 
              />
              <button 
                type="button"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className={`absolute right-4 top-1/2 -translate-y-1/2 p-2 rounded-xl transition-all ${showEmojiPicker ? 'bg-pink-500 text-white' : 'bg-white/5 text-white/40 hover:text-white'}`}
              >
                <Smile size={20} />
              </button>
            </div>
            <button type="submit" disabled={!inputText.trim()} className="bg-pink-500 text-white px-6 rounded-2xl font-bold hover:bg-pink-600 active:scale-95 transition-all disabled:opacity-50 disabled:active:scale-100"><Send size={20} /></button>
          </form>
        </div>
      </div>
    </div>
  );
};
