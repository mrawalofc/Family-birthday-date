import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface SlideshowImage {
  id: string;
  url: string;
  caption?: string;
  createdAt: string;
}

const DEFAULT_IMAGES = [
  {
    id: 'default-1',
    url: 'https://images.unsplash.com/photo-1518199266791-5375a83190b7?auto=format&fit=crop&q=80&w=1200',
    caption: 'Love is in the air'
  },
  {
    id: 'default-2',
    url: 'https://images.unsplash.com/photo-1516589174184-c6858b16ecb0?auto=format&fit=crop&q=80&w=1200',
    caption: 'Moments worth sharing'
  },
  {
    id: 'default-3',
    url: 'https://images.unsplash.com/photo-1522673607200-1648832cee98?auto=format&fit=crop&q=80&w=1200',
    caption: 'Forever together'
  }
];

export const Slideshow: React.FC = () => {
  const [images, setImages] = useState<SlideshowImage[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(0);

  const [lastLocalUpdate, setLastLocalUpdate] = useState(Date.now());

  useEffect(() => {
    const handleUpdate = () => setLastLocalUpdate(Date.now());
    window.addEventListener('albumUpdate', handleUpdate);
    return () => window.removeEventListener('albumUpdate', handleUpdate);
  }, []);

  useEffect(() => {
    // 1. Fetch from Firestore
    const q = query(
      collection(db, 'slideshow'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const userImages = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as SlideshowImage[];
      
      refreshWithLocal(userImages);
    });

    const refreshWithLocal = (firestoreImages: SlideshowImage[]) => {
      // 2. Fetch from Local Storage Albums
      const localAlbumsRaw = localStorage.getItem('love_world_albums');
      let localPhotos: SlideshowImage[] = [];
      if (localAlbumsRaw) {
        try {
          const albums = JSON.parse(localAlbumsRaw);
          albums.forEach((album: any) => {
            album.photos.forEach((photo: any, idx: number) => {
              localPhotos.push({
                id: `local-${album.id}-${idx}`,
                url: photo.url,
                caption: photo.caption || album.name,
                createdAt: album.createdAt
              });
            });
          });
        } catch (e) {
          console.error("Failed to parse local albums for slideshow", e);
        }
      }

      // Combine: Firestore first (synced), then Local (personal), then Default
      const combined = [...firestoreImages, ...localPhotos];
      
      if (combined.length === 0) {
        setImages(DEFAULT_IMAGES as SlideshowImage[]);
      } else {
        // Keep unique URLs to avoid duplicates
        const unique = Array.from(new Map(combined.map(img => [img.url, img])).values());
        setImages(unique);
      }
    };

    return () => unsubscribe();
  }, [lastLocalUpdate]);

  const paginate = useCallback((newDirection: number) => {
    setDirection(newDirection);
    setCurrentIndex((prev) => (prev + newDirection + images.length) % images.length);
  }, [images.length]);

  useEffect(() => {
    if (images.length === 0) return;
    
    const timer = setInterval(() => {
      paginate(1);
    }, 6000);

    return () => clearInterval(timer);
  }, [images.length, paginate]);

  if (images.length === 0) return null;

  const variants = {
    enter: (direction: number) => ({
      x: direction > 0 ? 1000 : -1000,
      opacity: 0,
      scale: 1.1,
    }),
    center: {
      zIndex: 1,
      x: 0,
      opacity: 1,
      scale: 1,
    },
    exit: (direction: number) => ({
      zIndex: 0,
      x: direction < 0 ? 1000 : -1000,
      opacity: 0,
      scale: 0.95,
    })
  };

  return (
    <div className="w-full max-w-5xl h-[350px] md:h-[500px] relative overflow-hidden rounded-[40px] shadow-2xl border border-white/10 mb-16 group bg-black/20">
      <AnimatePresence initial={false} custom={direction}>
        <motion.div
          key={images[currentIndex]?.id}
          custom={direction}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{
            x: { type: "spring", stiffness: 300, damping: 35 },
            opacity: { duration: 0.4 },
            scale: { duration: 1.2, ease: "easeOut" }
          }}
          className="absolute inset-0"
        >
          <img 
            src={images[currentIndex]?.url} 
            alt={images[currentIndex]?.caption || ''} 
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          
          <div className="absolute inset-x-0 bottom-0 p-8 md:p-12 text-center transform-gpu">
            <AnimatePresence mode="wait">
              {images[currentIndex]?.caption && (
                <motion.div 
                  key={`caption-${images[currentIndex].id}`}
                  initial={{ y: 20, opacity: 0, filter: 'blur(10px)' }}
                  animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
                  exit={{ y: -20, opacity: 0, filter: 'blur(10px)' }}
                  transition={{ duration: 0.6, delay: 0.2 }}
                >
                  <p className="text-white text-xl md:text-3xl font-serif italic drop-shadow-2xl leading-relaxed">
                    "{images[currentIndex].caption}"
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Manual Navigation Controls */}
      <div className="absolute inset-0 flex items-center justify-between px-4 md:px-6 pointer-events-none">
        <button
          onClick={() => paginate(-1)}
          className="p-3 md:p-4 rounded-full bg-white/5 hover:bg-white/10 text-white backdrop-blur-md border border-white/20 transition-all pointer-events-auto opacity-0 group-hover:opacity-100 hover:scale-110 active:scale-90"
          aria-label="Previous image"
        >
          <ChevronLeft size={24} />
        </button>
        <button
          onClick={() => paginate(1)}
          className="p-3 md:p-4 rounded-full bg-white/5 hover:bg-white/10 text-white backdrop-blur-md border border-white/20 transition-all pointer-events-auto opacity-0 group-hover:opacity-100 hover:scale-110 active:scale-90"
          aria-label="Next image"
        >
          <ChevronRight size={24} />
        </button>
      </div>

      {/* Progress Bar Container */}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10">
        <motion.div
          key={`progress-${currentIndex}`}
          initial={{ width: 0 }}
          animate={{ width: '100%' }}
          transition={{ duration: 6, ease: "linear" }}
          className="h-full bg-pink-500 shadow-[0_0_10px_rgba(236,72,153,0.5)]"
        />
      </div>

      {/* Navigation Indicators */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-3 z-10">
        {images.map((_, idx) => (
          <button
            key={idx}
            onClick={() => {
              setDirection(idx > currentIndex ? 1 : -1);
              setCurrentIndex(idx);
            }}
            className="group py-2"
          >
            <div className={`h-1.5 rounded-full transition-all duration-500 bg-white shadow-lg ${
              idx === currentIndex ? 'w-10 opacity-100 bg-pink-500' : 'w-4 opacity-30 group-hover:opacity-50'
            }`} />
          </button>
        ))}
      </div>
    </div>
  );
};
