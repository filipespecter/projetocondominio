import { useLayoutEffect, useRef, useState } from "react";
import { ResponsiveContainer } from "recharts";

// Only mount Recharts after layout, including after a hidden panel becomes visible.
export default function PlatformResponsiveContainer({ children }) {
  const ref = useRef(null);
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const node = ref.current;
    const measure = () => {
      const width = node.clientWidth;
      const height = node.clientHeight;
      setSize(prev => width && height
        ? (prev?.width === width && prev?.height === height ? prev : { width, height })
        : null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ width: "100%", height: "100%", minWidth: 0, minHeight: 0, contain: "size" }}>
      {size && <ResponsiveContainer {...size}>{children}</ResponsiveContainer>}
    </div>
  );
}
