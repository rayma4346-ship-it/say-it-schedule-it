import { useEffect, useRef } from 'react';

/** Things the phone's back button closes, newest last. */
const stack: { run: () => void }[] = [];

/** Close the top-most open thing. False when there is nothing left to close. */
export function goBack(): boolean {
  const top = stack.at(-1);
  if (!top) return false;
  top.run();
  return true;
}

/** While `active`, the back button calls `fn` instead of leaving the app. */
export function useBack(fn: () => void, active = true): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    if (!active) return;
    const entry = { run: () => latest.current() };
    stack.push(entry);
    return () => void stack.splice(stack.indexOf(entry), 1);
  }, [active]);
}
