import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, addDoc, query, orderBy, onSnapshot, deleteDoc, doc, Timestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { useAuthState } from 'react-firebase-hooks/auth';
import { Plus, Trash2, Image as ImageIcon, Loader2, X, AlertCircle } from 'lucide-react';

interface SlideshowImage {
  id: string;
  url: string;
  caption?: string;
  createdAt: string;
  userId: string;
}

export const SlideshowManager: React.FC<{ lang: 'bn' | 'en' }> = ({ lang }) => {
  const [user] = useAuthState(auth);
  const [images, setImages] = useState<SlideshowImage[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [newUrl, setNewUrl] = useState('');
  const [newCaption, setNewCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = {
    bn: {
      title: 'স্লাইডশো ম্যানেজমেন্ট',
      add: 'নতুন ছবি যোগ করুন',
      url: 'ছবির লিঙ্ক (URL)',
      upload: 'ছবি আপলোড করুন',
      caption: 'ক্যাপশন (ঐচ্ছিক)',
      save: 'সেভ করুন',
      cancel: 'বাতিল',
      noImages: 'কোনো কাস্টম ছবি নেই',
      error: 'ছবি যোগ করতে সমস্যা হয়েছে',
      limit: 'স্লাইডশোতে সর্বোচ্চ ১০টি ছবি রাখা যাবে',
      sizeLimit: 'ছবি ১ মেগাবাইটের কম হতে হবে'
    },
    en: {
      title: 'Slideshow Management',
      add: 'Add New Image',
      url: 'Image URL',
      upload: 'Upload Image',
      caption: 'Caption (Optional)',
      save: 'Save Image',
      cancel: 'Cancel',
      noImages: 'No custom images added',
      error: 'Failed to add image',
      limit: 'Maximum 10 images allowed',
      sizeLimit: 'Image must be less than 1MB'
    }
  };

  const l = t[lang];

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'slideshow'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const userImages = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as SlideshowImage[];
      setImages(userImages);
    });

    return () => unsubscribe();
  }, [user]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1024 * 1024) {
      setError(l.sizeLimit);
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setSelectedFile(reader.result as string);
      setNewUrl(''); // Clear URL if file is selected
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleAdd = async () => {
    const finalUrl = selectedFile || newUrl.trim();
    if (!user || !finalUrl) return;
    if (images.length >= 10) {
      setError(l.limit);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await addDoc(collection(db, 'slideshow'), {
        url: finalUrl,
        caption: newCaption.trim(),
        userId: user.uid,
        createdAt: new Date().toISOString()
      });
      setNewUrl('');
      setNewCaption('');
      setSelectedFile(null);
      setIsAdding(false);
    } catch (err) {
      console.error(err);
      setError(l.error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'slideshow', id));
    } catch (err) {
      console.error(err);
    }
  };

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-bold text-white flex items-center gap-2">
          <ImageIcon size={20} className="text-pink-500" />
          {l.title}
        </h3>
        {!isAdding && (
          <button
            onClick={() => setIsAdding(true)}
            className="p-2 bg-pink-500 text-white rounded-xl hover:bg-pink-600 transition-all active:scale-95"
          >
            <Plus size={20} />
          </button>
        )}
      </div>

      <AnimatePresence>
        {isAdding && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-white/5 border border-white/10 rounded-[24px] p-6 space-y-4 overflow-hidden"
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">{l.upload}</label>
                  <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-white/10 rounded-xl cursor-pointer hover:bg-white/5 transition-all overflow-hidden relative group">
                    {selectedFile ? (
                      <>
                        <img src={selectedFile} alt="Preview" className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <Plus size={24} className="text-white" />
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center pt-5 pb-6">
                        <Plus size={24} className="text-white/20 mb-2" />
                        <p className="text-[10px] text-white/30 truncate px-2">{l.upload}</p>
                      </div>
                    )}
                    <input type="file" className="hidden" accept="image/*" onChange={handleFileChange} />
                  </label>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">{l.url}</label>
                    <input
                      type="text"
                      value={newUrl}
                      onChange={(e) => {
                        setNewUrl(e.target.value);
                        setSelectedFile(null);
                      }}
                      className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-pink-500 outline-none transition-all"
                      placeholder="https://..."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest ml-1">{l.caption}</label>
                    <input
                      type="text"
                      value={newCaption}
                      onChange={(e) => setNewCaption(e.target.value)}
                      className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-pink-500 outline-none transition-all"
                      placeholder={l.caption}
                    />
                  </div>
                </div>
              </div>
              
              {error && (
                <div className="flex items-center gap-2 text-red-400 text-xs bg-red-400/10 p-3 rounded-xl border border-red-400/20">
                  <AlertCircle size={14} />
                  {error}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setIsAdding(false);
                    setSelectedFile(null);
                  }}
                  className="flex-1 py-3 bg-white/5 text-white/60 rounded-xl font-bold hover:bg-white/10 transition-all"
                >
                  {l.cancel}
                </button>
                <button
                  onClick={handleAdd}
                  disabled={loading || (!newUrl.trim() && !selectedFile)}
                  className="flex-[2] py-3 bg-pink-500 text-white rounded-xl font-bold hover:bg-pink-600 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {loading ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                  {l.save}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {images.map((img) => (
          <motion.div
            key={img.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="group relative aspect-video rounded-xl overflow-hidden border border-white/10 bg-black/20"
          >
            <img src={img.url} alt="" className="w-full h-full object-cover transition-transform group-hover:scale-110" />
            {(img.userId === user.uid) && (
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                <button
                  onClick={() => handleDelete(img.id)}
                  className="p-2 bg-red-500 text-white rounded-full hover:scale-110 active:scale-95 transition-all shadow-lg"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            )}
            {img.caption && (
              <div className="absolute bottom-0 left-0 right-0 p-1.5 bg-black/60 backdrop-blur-sm text-[8px] text-white/80 text-center truncate">
                {img.caption}
              </div>
            )}
          </motion.div>
        ))}
        {images.length === 0 && !isAdding && (
          <div className="col-span-full py-10 text-center space-y-2 border-2 border-dashed border-white/5 rounded-[32px]">
            <ImageIcon size={32} className="mx-auto text-white/10" />
            <p className="text-white/20 text-xs font-medium italic">{l.noImages}</p>
          </div>
        )}
      </div>
    </div>
  );
};
