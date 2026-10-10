"use client";

import { useEffect, useRef, useState } from "react";
import { GrokBot, type AnimationName } from "@/public/Eats-Bot/grok-bot.index";

const guideSteps = {
  welcome: {
    expression: "excited",
    message: "Hi! Choose your city and I’ll help you find something delicious nearby.",
  },
  city: {
    expression: "curious",
    message: "Choose a city or use your location to see nearby restaurants, menus, and deals.",
  },
  cities: {
    expression: "happy",
    message: "Pick a city to open its local Eats marketplace.",
  },
  discovery: {
    expression: "searching",
    message: "Browse restaurants, dishes, deals, or cities. Tap any result to see more.",
  },
  coverage: {
    expression: "thinking",
    message: "Use the map or city list to check where Eats is available.",
  },
  faq: {
    expression: "listening",
    message: "Tap a question to reveal a quick answer about Eats.",
  },
  cta: {
    expression: "excited",
    message: "Ready to explore? Choose a city to get started.",
  },
  footer: {
    expression: "happy",
    message: "Here you’ll find useful links, restaurant signup, and Eats policies.",
  },
} satisfies Record<string, { expression: AnimationName; message: string }>;

type GuideStep = keyof typeof guideSteps;

const discoveryMessages: Record<string, string> = {
  Restaurants: "Open a restaurant to see its menu, details, and available options.",
  Menu: "Tap a dish to see its details and choose any add-ons.",
  Deals: "Open a deal to check what’s included before adding it to your order.",
  Cities: "Choose a city to browse that local marketplace.",
};

const NOTIFICATION_DURATION_MS = 7000;

export function LandingScrollGuide() {
  const [activeStep, setActiveStep] = useState<GuideStep>("welcome");
  const [message, setMessage] = useState(guideSteps.welcome.message);
  const [expression, setExpression] = useState<AnimationName>(guideSteps.welcome.expression);
  const [notificationVisible, setNotificationVisible] = useState(true);
  const [motionAllowed, setMotionAllowed] = useState(false);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeStepRef = useRef(activeStep);

  useEffect(() => {
    activeStepRef.current = activeStep;
  }, [activeStep]);

  const showNotification = (nextMessage: string, nextExpression: AnimationName) => {
    setMessage(nextMessage);
    setExpression(nextExpression);
    setNotificationVisible(true);
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    dismissTimer.current = setTimeout(() => setNotificationVisible(false), NOTIFICATION_DURATION_MS);
  };

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setMotionAllowed(!reduceMotion.matches);
    updateMotionPreference();
    reduceMotion.addEventListener("change", updateMotionPreference);

    dismissTimer.current = setTimeout(() => setNotificationVisible(false), 9000);
    return () => {
      reduceMotion.removeEventListener("change", updateMotionPreference);
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, []);

  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>("[data-eats-guide]");
    if (!targets.length) return;

    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      const next = visible?.target.getAttribute("data-eats-guide") as GuideStep | null;
      if (next && next in guideSteps && next !== activeStepRef.current) {
        activeStepRef.current = next;
        setActiveStep(next);
        showNotification(guideSteps[next].message, guideSteps[next].expression);
      }
    }, { rootMargin: "-18% 0px -62% 0px", threshold: [0, 0.15, 0.35, 0.6] });

    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;

      const filter = event.target.closest<HTMLElement>('[aria-label="Filter discovery cards"] button[aria-pressed="true"]');
      const label = filter?.textContent?.trim();
      if (label && discoveryMessages[label]) {
        showNotification(discoveryMessages[label], label === "Deals" ? "playful" : "curious");
        return;
      }

      if (event.target.closest('[data-eats-guide="city"] button')) {
        showNotification("Choose a city from the list, or use your location to find nearby options.", "curious");
        return;
      }

      const faqTrigger = event.target.closest<HTMLElement>('[data-eats-guide="faq"] button[aria-expanded]');
      if (faqTrigger) {
        const open = faqTrigger.getAttribute("aria-expanded") === "true";
        showNotification(open ? "There’s the answer. Open another question if you need more help." : "Tap a question to reveal its answer.", open ? "happy" : "listening");
        return;
      }

      if (event.target.closest('a[href="/partner"]')) {
        showNotification("The restaurant partner page has details on joining Eats.", "excited");
      }
    };

    const onFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLInputElement)) return;
      if (event.target.closest('[data-eats-guide="discovery"]')) {
        showNotification("Search for a restaurant or dish, then use the tabs to narrow your browsing.", "thinking");
      }
    };

    document.addEventListener("click", onClick);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("focusin", onFocus);
    };
  }, [activeStep]);

  return (
    <aside className="fixed bottom-4 right-3 z-[70] flex items-end gap-2 sm:bottom-6 sm:right-6" aria-label="Eats-Bot guide">
      {notificationVisible ? (
        <div key={message} className="relative mb-1 w-[min(17rem,calc(100vw-6.25rem))] animate-in fade-in slide-in-from-right-2 duration-300 sm:w-72">
          <p className="rounded-2xl rounded-br-md border border-border/80 border-l-[3px] border-l-primary bg-background/95 px-3.5 py-3 text-[13px] leading-5 text-foreground shadow-xl shadow-black/15 backdrop-blur-md" aria-live="polite">
            {message}
          </p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => {
          if (notificationVisible) {
            setNotificationVisible(false);
            if (dismissTimer.current) clearTimeout(dismissTimer.current);
          } else {
            const current = guideSteps[activeStep];
            showNotification(current.message, current.expression);
          }
        }}
        aria-label={notificationVisible ? "Dismiss Eats-Bot tip" : "Show Eats-Bot tip"}
        aria-expanded={notificationVisible}
        className={`eats-bot-float relative grid size-[4.25rem] shrink-0 place-items-center overflow-hidden rounded-full border-2 border-primary/25 bg-white shadow-lg shadow-black/20 transition duration-300 hover:-translate-y-1 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${motionAllowed ? "" : "[animation:none]"}`}
      >
        <GrokBot animation={expression} playing={motionAllowed} size={58} className="pointer-events-none" style={{ transform: "scaleX(-1)" }} />
        {!notificationVisible ? <span className="absolute right-0 top-0 size-3 rounded-full border-2 border-white bg-primary" aria-hidden="true" /> : null}
      </button>
    </aside>
  );
}
