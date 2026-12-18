import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { tween } from '../motion';

let played = false; // entrance animations run once per page load, never when navigating back to a page

/** Subtle staggered entrance for page sections; `delay` staggers siblings. */
export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const [animate] = useState(() => !played);
  useEffect(() => { played = true; }, []);
  return <motion.div className={className} initial={animate ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ ...tween('slow'), delay }}>{children}</motion.div>;
}
