"use client";

import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";

export function PageLoader({ isNavigating }: { isNavigating?: boolean }) {
  return (
    <AnimatePresence>
      {isNavigating && (
        <motion.div
          className="fixed inset-0 z-[99999] flex items-center justify-center pointer-events-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3, ease: "easeOut" } }}
        >
          {/* Professional, sleek backdrop */}
          <div className="absolute inset-0 bg-background/40 backdrop-blur-md" />
          
          {/* Floating logo and text directly on the blur */}
          <motion.div 
            className="relative z-10 flex items-center"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
          >
            {/* The Logo dropping in and bouncing (Loops continuously) */}
            <motion.div
              animate={{ 
                y: [-20, 5, -2, 0, 0, 10, -20],
                opacity: [0, 1, 1, 1, 1, 0, 0],
                scale: [0.8, 1, 1, 1, 1, 0.8, 0.8]
              }}
              transition={{ 
                duration: 2.5,
                repeat: Infinity,
                times: [0, 0.1, 0.15, 0.2, 0.75, 0.85, 1],
                ease: ["easeOut", "easeInOut", "easeOut", "linear", "easeIn", "linear"]
              }}
              className="relative z-10 flex shrink-0"
            >
              <Image src="/Eats/Logo.png" alt="Loading" width={30} height={30} className="object-contain" priority />
            </motion.div>
            
            {/* The text sliding out to the right (Loops continuously) */}
            <motion.div 
              className="flex items-center relative z-10 overflow-hidden"
              animate={{ 
                maxWidth: [0, 0, 60, 60, 0, 0], 
                opacity: [0, 0, 1, 1, 0, 0],
                marginLeft: [0, 0, -3, -3, 0, 0]
              }}
              transition={{ 
                duration: 2.5,
                repeat: Infinity,
                times: [0, 0.2, 0.35, 0.7, 0.8, 1],
                ease: ["linear", "easeOut", "linear", "easeIn", "linear"]
              }}
            >
              <span className="font-sans text-[26px] font-extrabold tracking-tight leading-none text-foreground whitespace-nowrap pl-0.5">
                ats<span className="text-primary">.</span>
              </span>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
