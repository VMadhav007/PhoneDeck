import React, { useEffect, useRef } from 'react';
import { Image } from 'expo-image';

export default function PausableImage({ playing, ...props }) {
  const image = useRef(null);

  useEffect(() => {
    const view = image.current;
    // Android reads autoplay when loading an image. Update an existing drawable directly.
    const change = playing ? view?.startAnimating() : view?.stopAnimating();
    change?.catch(() => {});
  }, [playing]);

  return <Image {...props} ref={image} autoplay={playing} />;
}
