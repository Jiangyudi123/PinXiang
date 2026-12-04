import { useState, useEffect, useRef } from "react";

export interface MobileBreakpoints {
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  width: number;
  height: number;
}

export function useMobileDetect(): MobileBreakpoints {
  const [breakpoint, setBreakpoint] = useState<MobileBreakpoints>({
    isMobile: false,
    isTablet: false,
    isDesktop: true,
    width: window.innerWidth,
    height: window.innerHeight,
  });

  useEffect(() => {
    const updateBreakpoint = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      
      setBreakpoint({
        isMobile: width < 768,
        isTablet: width >= 768 && width < 1024,
        isDesktop: width >= 1024,
        width,
        height,
      });
    };

    updateBreakpoint();
    window.addEventListener("resize", updateBreakpoint);
    return () => window.removeEventListener("resize", updateBreakpoint);
  }, []);

  return breakpoint;
}

interface TouchState {
  startX: number;
  startY: number;
  distX: number;
  distY: number;
  startTime: number;
}

export function useSwipe(onSwipeLeft?: () => void, onSwipeRight?: () => void) {
  const touchRef = useRef<TouchState | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchRef.current = {
      startX: e.touches[0].clientX,
      startY: e.touches[0].clientY,
      distX: 0,
      distY: 0,
      startTime: Date.now(),
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchRef.current) return;
    touchRef.current.distX = e.touches[0].clientX - touchRef.current.startX;
    touchRef.current.distY = e.touches[0].clientY - touchRef.current.startY;
  };

  const handleTouchEnd = () => {
    if (!touchRef.current) return;
    const { distX, distY, startTime } = touchRef.current;
    const duration = Date.now() - startTime;
    const velocity = Math.abs(distX) / duration;

    if (Math.abs(distX) > 50 && Math.abs(distX) > Math.abs(distY) * 1.5) {
      if (distX > 0) {
        onSwipeRight?.();
      } else {
        onSwipeLeft?.();
      }
    }

    touchRef.current = null;
  };

  return { handleTouchStart, handleTouchMove, handleTouchEnd };
}
