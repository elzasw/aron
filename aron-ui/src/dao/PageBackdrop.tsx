import { makeStyles } from "@fluentui/react-components";
import { useEffect, useRef } from "react";

/**
 * The width of the tiny copy the blur is drawn into. A blurred image has no
 * detail left to lose, so the copy scaled up looks the same as a blur of the
 * whole viewer - which the browser would redo on every resize of the viewer -
 * and showing it costs no more than showing any image.
 */
const TINY_WIDTH = 32;
/** At that width: the look of a 48px blur over a viewer some 600px wide. */
const TINY_BLUR = 3;
/** The page drawn this much larger than the copy: the blur's faded rim falls outside it. */
const OVERSCAN = 1.25;
/** Dimmed, so the page's own edge still stands out against its colours. */
const TINY_FILTER = `blur(${TINY_BLUR}px) brightness(0.8) saturate(1.2)`;

const useStyles = makeStyles({
  root: {
    position: "absolute",
    inset: 0,
    zIndex: 0,
    overflow: "hidden",
    pointerEvents: "none",
  },
  canvas: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
});

interface PageBackdropProps {
  /** A small picture of the page: its thumbnail. */
  url: string;
}

/**
 * The page's own colours around it instead of a flat grey: the page blurred
 * past recognition. Blurred rather than sampled at the page's edges, which on
 * a scan are often the scanner's dark border. Until the picture is drawn, and
 * if it fails, the viewer's grey shows through.
 */
export default function PageBackdrop({ url }: PageBackdropProps) {
  const styles = useStyles();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const draw = async () => {
      const image = new Image();
      image.src = url;
      let decoded = true;
      try {
        await image.decode();
      } catch {
        decoded = false;
      }
      const canvas = canvasRef.current;
      if (cancelled || !canvas) {
        return;
      }
      if (!decoded) {
        // no colours of this page: not the previous page's either
        canvas.width = 0;
        return;
      }
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      const height = Math.max(1, Math.round((TINY_WIDTH * image.naturalHeight) / image.naturalWidth));
      canvas.width = TINY_WIDTH;
      canvas.height = height;
      context.filter = TINY_FILTER;
      const drawnWidth = TINY_WIDTH * OVERSCAN;
      const drawnHeight = height * OVERSCAN;
      context.drawImage(
        image,
        (TINY_WIDTH - drawnWidth) / 2,
        (height - drawnHeight) / 2,
        drawnWidth,
        drawnHeight,
      );
    };
    void draw();
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <div aria-hidden="true" className={styles.root}>
      <canvas ref={canvasRef} width={0} height={0} className={styles.canvas} />
    </div>
  );
}
