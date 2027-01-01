'use client';

import { useGSAP } from '@gsap/react';
import { clsx, type ClassValue } from 'clsx';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useRef, useState, type ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

// Guard plugin registration for Next.js SSR safety while remaining Vite-portable.
if (typeof window !== 'undefined') {
  gsap.registerPlugin(useGSAP, ScrollTrigger);
}

// Host projects typically import `cn` from `@/lib/utils`.
function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export interface ChoreographyChapter {
  readonly id: string;
  readonly indexLabel: string;
  readonly title: string;
  readonly summary: string;
  readonly metricLabel: string;
  readonly metricValue: string;
}

export interface GsapScrollChoreographyProps extends ComponentProps<'section'> {
  readonly heading: string;
  readonly chapters: readonly ChoreographyChapter[];
}

export function GsapScrollChoreography({
  heading,
  chapters,
  className,
  ref,
  ...props
}: GsapScrollChoreographyProps) {
  const scopeRef = useRef<HTMLDivElement>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    chapters[0]?.id ?? '',
  );

  const { contextSafe } = useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add(
        {
          isDesktop: '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
          isMobile: '(max-width: 1023px) and (prefers-reduced-motion: no-preference)',
          reduceMotion: '(prefers-reduced-motion: reduce)',
        },
        (context) => {
          const { isDesktop, isMobile, reduceMotion } =
            context.conditions ?? {};

          // Reduced-motion contract: settle every target visibly at opacity 1 with zero spatial travel.
          if (reduceMotion) {
            gsap.set('[data-gsap="chapter"], [data-gsap="progress-bar"]', {
              opacity: 1,
              y: 0,
              scaleX: 1,
              clearProps: 'transform',
            });
            return;
          }

          // Compositor-only progress indicator linked directly to container scroll
          gsap.fromTo(
            '[data-gsap="progress-bar"]',
            { scaleX: 0 },
            {
              scaleX: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: '[data-gsap="chapters-track"]',
                start: 'top 75%',
                end: 'bottom 45%',
                scrub: 0.4,
                invalidateOnRefresh: true,
              },
            },
          );

          const chapterNodes = gsap.utils.toArray<HTMLElement>(
            '[data-gsap="chapter"]',
          );

          chapterNodes.forEach((chapterNode) => {
            gsap.fromTo(
              chapterNode,
              {
                opacity: 0,
                y: isDesktop ? 28 : isMobile ? 16 : 0,
              },
              {
                opacity: 1,
                y: 0,
                duration: isDesktop ? 0.55 : 0.35,
                ease: 'power3.out',
                clearProps: 'transform',
                scrollTrigger: {
                  trigger: chapterNode,
                  start: 'top 82%',
                  once: true,
                },
              },
            );
          });
        },
      );
    },
    { scope: scopeRef, dependencies: [chapters.length] },
  );

  // Event-triggered animations are wrapped with contextSafe so GSAP reverts them cleanly on unmount.
  const handleInspectChapter = contextSafe((chapterId: string) => {
    setSelectedChapterId(chapterId);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      return;
    }

    const safeChapterId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(chapterId)
        : chapterId.replace(/["\\]/g, '\\$&');
    const selector = `[data-chapter-id="${safeChapterId}"]`;
    gsap.fromTo(
      selector,
      { scale: 0.992 },
      {
        scale: 1,
        duration: 0.24,
        ease: 'power2.out',
        clearProps: 'transform',
      },
    );
  });

  return (
    <section
      ref={ref}
      aria-label={heading}
      data-slot="gsap-scroll-choreography"
      className={cn(
        'w-full border-y border-border bg-background py-16 text-foreground',
        className,
      )}
      {...props}
    >
      <div ref={scopeRef} className="mx-auto max-w-6xl px-6">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,20rem)_1fr] lg:items-start">
          <div className="space-y-4 lg:sticky lg:top-24">
            <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
              Sequence Telemetry
            </p>
            <h2 className="text-2xl font-medium tracking-[-0.025em] text-balance leading-tight">
              {heading}
            </h2>
            <div
              aria-hidden="true"
              className="h-0.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                data-gsap="progress-bar"
                className="h-full origin-left bg-primary"
              />
            </div>
          </div>

          <ol data-gsap="chapters-track" className="grid gap-4">
            {chapters.map((chapter) => {
              const isSelected = chapter.id === selectedChapterId;

              return (
                <li
                  key={chapter.id}
                  data-gsap="chapter"
                  data-chapter-id={chapter.id}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleInspectChapter(chapter.id)}
                    className={cn(
                      'grid w-full gap-4 rounded-xl border p-5 text-left transition-colors duration-150 motion-reduce:transition-none sm:grid-cols-[1fr_auto]',
                      'outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      isSelected
                        ? 'border-foreground/25 bg-card text-card-foreground'
                        : 'border-border bg-card/60 text-card-foreground hover:border-foreground/20',
                    )}
                  >
                    <div className="space-y-1.5">
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {chapter.indexLabel}
                      </span>
                      <h3 className="text-base font-medium tracking-[-0.015em] text-foreground">
                        {chapter.title}
                      </h3>
                      <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground text-pretty">
                        {chapter.summary}
                      </p>
                    </div>
                    <div className="flex flex-col items-start justify-center sm:items-end">
                      <span className="font-mono text-xs text-muted-foreground uppercase">
                        {chapter.metricLabel}
                      </span>
                      <span className="text-xl font-medium tracking-[-0.02em] text-foreground tabular-nums">
                        {chapter.metricValue}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
