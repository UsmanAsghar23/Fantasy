"use client";

import { cn } from "@/lib/utils";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export type HeroClip = { id: string; video: string; poster: string };

export function HeroMedia({
  clips,
  index,
  stillOnly,
}: {
  clips: HeroClip[];
  index: number;
  stillOnly: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const [onScreen, setOnScreen] = useState(true);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    videos.current.forEach((video, i) => {
      if (!video) return;
      if (i === index && onScreen && !stillOnly) {
        video.muted = true;
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  }, [index, onScreen, stillOnly]);

  useEffect(() => {
    const video = videos.current[index];
    if (video) video.currentTime = 0;
  }, [index]);

  const next = (index + 1) % clips.length;

  return (
    <div ref={root} aria-hidden className="absolute inset-0">
      {clips.map((clip, i) => (
        <div
          key={clip.id}
          className={cn(
            "hero-media absolute inset-0 transition-opacity duration-1000 ease-out",
            i === index ? "opacity-100" : "opacity-0",
          )}
        >
          {stillOnly ? (
            <Image
              src={clip.poster}
              alt=""
              fill
              priority={i === 0}
              sizes="100vw"
              className="object-cover"
            />
          ) : (
            <video
              ref={(el) => {
                videos.current[i] = el;
              }}
              src={clip.video}
              poster={clip.poster}
              muted
              loop
              playsInline
              disablePictureInPicture
              preload={i === index || i === next ? "auto" : "none"}
              className="h-full w-full object-cover"
            />
          )}
        </div>
      ))}
    </div>
  );
}
