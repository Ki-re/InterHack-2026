import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

const HASH_INDEX: Record<string, number> = {
  "#landing": 0,
  "#how": 1,
  "#landing-2": 1,
  "#models": 2,
  "#landing-3": 2,
  "#team": 3,
  "#landing-4": 3,
};

function prefersMotion() {
  return typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function sectionOffset(index: number): number {
  const target = document.getElementById(`s${index + 1}`);
  const first = document.getElementById("s1");
  if (!target || !first) return 0;
  return target.offsetTop - first.offsetTop;
}

/** Coordinates `html.land`, section `IntersectionObserver`, hash jumps, and section smooth scroll (D542-551). */
export function useSections(onArriveSection2: () => void) {
  const { hash } = useLocation();
  const initialIndex = HASH_INDEX[hash] ?? 0;
  const [active, setActive] = useState(initialIndex);
  const onArriveRef = useRef(onArriveSection2);
  onArriveRef.current = onArriveSection2;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("land");
    return () => root.classList.remove("land");
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sections = [1, 2, 3, 4]
      .map((n) => document.getElementById(`s${n}`))
      .filter((el): el is HTMLElement => el !== null);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = Number(entry.target.id.slice(1)) - 1;
          setActive(index);
          if (index === 1) onArriveRef.current();
        }
      },
      { rootMargin: "-50% 0px -49% 0px" },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const firstHashScroll = useRef(true);
  useEffect(() => {
    const index = HASH_INDEX[hash];
    if (index === undefined) {
      firstHashScroll.current = false;
      return;
    }
    const instant = firstHashScroll.current || !prefersMotion();
    firstHashScroll.current = false;
    setActive(index);
    window.scrollTo({ top: sectionOffset(index), behavior: instant ? "auto" : "smooth" });
    if (index === 1) onArriveRef.current();
  }, [hash]);

  const scrollToSection = useCallback((index: number) => {
    setActive(index);
    window.scrollTo({
      top: sectionOffset(index),
      behavior: prefersMotion() ? "smooth" : "auto",
    });
  }, []);

  return { active, scrollToSection };
}
