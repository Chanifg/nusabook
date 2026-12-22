"use client";

import { useState, type ImgHTMLAttributes } from "react";

interface TripImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  fallbackSrc?: string;
}

export function TripImage({
  src,
  alt,
  fallbackSrc = "/images/trips/bromo-sunrise.jpg",
  className = "w-full h-full object-cover",
  onError,
  ...rest
}: TripImageProps) {
  const [imgSrc, setImgSrc] = useState<string>(
    typeof src === "string" && src.trim().length > 0 ? src : fallbackSrc
  );

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={imgSrc}
      alt={alt || "Destinasi Wisata Nusabook"}
      className={className}
      onError={(e) => {
        if (imgSrc !== fallbackSrc) {
          setImgSrc(fallbackSrc);
        }
        if (onError) onError(e);
      }}
    />
  );
}
