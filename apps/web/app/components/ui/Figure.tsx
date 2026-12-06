import { useState } from "react";

/**
 * 原文的图加一行图注。图加载失败就整块不显示：onError 管页面接上之后失败的，
 * ref 管服务端渲染的图在 React 接上之前就已经失败的。不直接删 DOM，免得 React 下次更新时找不到节点。
 */
export function Figure({ src, caption, eager = false, className = "card overflow-hidden p-3" }: { src: string; caption?: string; eager?: boolean; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <figure className={className}>
      <img
        src={src}
        alt=""
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="w-full"
        onError={() => setFailed(true)}
        ref={(img) => { if (img?.complete && !img.naturalWidth) setFailed(true); }}
      />
      {caption && <figcaption className="mt-2 text-ui-caption text-ink-4">{caption}</figcaption>}
    </figure>
  );
}
