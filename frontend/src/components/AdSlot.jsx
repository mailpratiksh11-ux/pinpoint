import { useEffect, useRef, useState } from "react";
import { adSlot, fillAds } from "../ads.js";

/**
 * A slot the server may fill with AdSense. It stays hidden (and takes no
 * space) when ads are not configured.
 */
export default function AdSlot({ name, as: Tag = "div", className = "", ...rest }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const unit = adSlot(name);
    if (!unit || !ref.current) return;
    ref.current.append(unit);
    fillAds(ref.current);
    setShown(true);
    return () => unit.remove();
  }, [name]);

  return <Tag ref={ref} className={className} hidden={!shown} {...rest} />;
}
