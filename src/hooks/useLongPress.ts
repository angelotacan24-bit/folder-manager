import { useCallback, useEffect, useRef, useState } from 'react';

interface LongPressOptions {
  delay?: number;
  moveThreshold?: number;
  onLongPress: (clientX: number, clientY: number) => void;
}

export function useLongPress({
  delay = 480,
  moveThreshold = 10,
  onLongPress,
}: LongPressOptions) {
  const [pressing, setPressing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const callbackRef = useRef(onLongPress);

  callbackRef.current = onLongPress;

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
    setPressing(false);
  }, []);

  useEffect(() => clear, [clear]);

  const start = useCallback(
    (x: number, y: number) => {
      clear();
      longPressTriggeredRef.current = false;
      startPosRef.current = { x, y };
      setPressing(true);
      timerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        setPressing(false);
        timerRef.current = null;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(18);
          }
        } catch {
          // ignore vibration errors on restricted devices
        }
        callbackRef.current(x, y);
      }, delay);
    },
    [clear, delay]
  );

  const handleMove = useCallback(
    (x: number, y: number) => {
      if (!startPosRef.current) return;
      const dx = Math.abs(x - startPosRef.current.x);
      const dy = Math.abs(y - startPosRef.current.y);
      if (dx > moveThreshold || dy > moveThreshold) {
        clear();
      }
    },
    [clear, moveThreshold]
  );

  const consumeClickSuppression = useCallback(() => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return true;
    }
    return false;
  }, []);

  const handlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      if (t) start(t.clientX, t.clientY);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t = e.touches[0];
      if (t) handleMove(t.clientX, t.clientY);
    },
    onTouchEnd: () => clear(),
    onTouchCancel: () => clear(),
    onMouseDown: (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      start(e.clientX, e.clientY);
    },
    onMouseMove: (e: React.MouseEvent) => {
      handleMove(e.clientX, e.clientY);
    },
    onMouseUp: () => clear(),
    onMouseLeave: () => clear(),
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      clear();
      longPressTriggeredRef.current = false;
      callbackRef.current(e.clientX, e.clientY);
    },
  };

  return { handlers, pressing, consumeClickSuppression };
}
