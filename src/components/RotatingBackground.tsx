import React, { useEffect, useRef, useState } from 'react';

const BACKGROUNDS = [
  '/backgrounds/dragon-01.svg',
  '/backgrounds/tiger-01.svg',
  '/backgrounds/dragon-02.svg',
  '/backgrounds/tiger-02.svg',
  '/backgrounds/dragon-03.svg',
  '/backgrounds/tiger-03.svg',
  '/backgrounds/dragon-04.svg',
  '/backgrounds/tiger-04.svg',
];

export function RotatingBackground() {
  const activeIndexRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [previousIndex, setPreviousIndex] = useState(BACKGROUNDS.length - 1);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextIndex = (activeIndexRef.current + 1) % BACKGROUNDS.length;
      setPreviousIndex(activeIndexRef.current);
      activeIndexRef.current = nextIndex;
      setActiveIndex(nextIndex);
    }, 9000);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="gdt-rotating-background" aria-hidden="true">
      <img
        className="gdt-background-image gdt-background-previous"
        src={BACKGROUNDS[previousIndex]}
        alt=""
      />
      <img
        className="gdt-background-image gdt-background-active"
        src={BACKGROUNDS[activeIndex]}
        alt=""
      />
      <div className="gdt-background-shade" />
    </div>
  );
}
