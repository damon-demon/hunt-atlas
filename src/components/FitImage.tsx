/**
 * The whole image (never cropped) inside a fixed-size box; the empty bands around it show a blurred,
 * enlarged copy of the same image. The parent sets the box (position: relative + size/aspect-ratio).
 */
export function FitImage({ src, alt, lazy = false }: { src: string; alt: string; lazy?: boolean }) {
  const loading = lazy ? 'lazy' : undefined;
  return (
    <>
      <img className="fit-bg" src={src} alt="" aria-hidden="true" loading={loading} decoding="async" />
      <img className="fit-fg" src={src} alt={alt} loading={loading} decoding="async" />
    </>
  );
}
