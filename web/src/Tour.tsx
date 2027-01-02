import { useEffect, useRef } from 'react';
import { driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import { Icon } from './Identity';
import './tour.css';

// Driver renders HTML. Keep the copy static and never interpolate account or recording data.
const workspace: DriveStep[] = [
  {
    element: '#workspace-navigation a[href="#recordings"]',
    popover: {
      title: 'Start in Library',
      description: 'Pick two videos that caught the same sound, like a laugh or a cheer.',
    },
  },
  {
    element: '#workspace-navigation a[href="#discoveries"]',
    popover: {
      title: 'Find the other angle',
      description: 'Turn on private discovery, then pause on the sound both cameras heard.',
    },
  },
  {
    element: '#workspace-navigation a[href="#wishes"]',
    popover: {
      title: 'Still missing a video?',
      description: 'Save a wish to check future recordings. You can stop the search here.',
    },
  },
  {
    element: '#workspace-navigation a[href="#events"]',
    popover: {
      title: 'Filmed with friends?',
      description: 'Join an event to compare videos. Each person chooses which seconds to share.',
    },
  },
];

const sample: DriveStep[] = [
  {
    element: '.sample-moment .cs-matte',
    popover: {
      title: 'Watch the parents',
      description: 'Listen for the balloon pop or follow the captions.',
    },
  },
  {
    element: '.sample-moment .cs-marker-bar',
    popover: {
      title: 'Use the red mark',
      description: 'The mark starts at the pop. Move it to compare a different sound.',
    },
  },
  {
    element: '.sample-moment .solo-panel',
    popover: {
      title: 'Search Alex’s videos',
      description: 'If the sounds line up, you can watch both cameras together.',
    },
  },
];

type TourProps = {
  kind: 'sample' | 'workspace';
  open: boolean;
  setOpen: (open: boolean) => void;
  returnTo?: string;
};

export function Tour({ kind, open, setOpen, returnTo }: TourProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const target = returnTo ? document.getElementById(returnTo) : trigger.current;
    if (kind === 'sample') document.querySelector<HTMLVideoElement>('.sample-moment .cs-video')?.pause();
    let mounted = true;
    const tour = driver({
      steps: kind === 'sample' ? sample : workspace,
      animate: false,
      waitForElement: 2500,
      disableActiveInteraction: true,
      focus: 'popover',
      showProgress: true,
      progressText: '{{current}} of {{total}}',
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Done',
      closeBtnLabel: 'Close tour',
      onPopoverRender: ({ previousButton }, { index, driver }) => {
        if (index !== 0) return;
        const skip = document.createElement('button');
        skip.type = 'button';
        skip.textContent = 'Skip tour';
        skip.className = 'driver-popover-footer-btn';
        skip.onclick = () => driver.destroy();
        previousButton.replaceWith(skip);
      },
      popoverClass: 'cs-tour',
      stageRadius: 14,
      stagePadding: 4,
      overlayColor: '#121523',
      overlayOpacity: 0.62,
      onDestroyed: () => {
        if (!mounted) return;
        setOpen(false);
        requestAnimationFrame(() => {
          // Driver already restores focus when it can. Don't take it back from
          // a workspace control the user reached before this frame.
          if (returnTo && document.activeElement !== document.body) return;
          target?.focus();
        });
      },
    });
    tour.drive();
    return () => {
      mounted = false;
      tour.destroy();
    };
  }, [open, kind, setOpen, returnTo]);

  if (returnTo) return null;
  return (
    <button type="button" className="tour-trigger" ref={trigger} aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      <Icon name="info" /> {kind === 'sample' ? 'Show me how' : 'Take a tour'}
    </button>
  );
}
