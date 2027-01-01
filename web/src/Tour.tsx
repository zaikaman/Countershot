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
      description: 'Add two videos of the same moment. Pick clips where both cameras heard the same sound, like a laugh or a cheer.',
    },
  },
  {
    element: '#workspace-navigation a[href="#discoveries"]',
    popover: {
      title: 'Find the other angle',
      description: 'Turn on private discovery in Discoveries. Pause a video on that sound and choose “Find another angle” to search around it.',
    },
  },
  {
    element: '#workspace-navigation a[href="#wishes"]',
    popover: {
      title: 'Still missing a video?',
      description: 'Save a search as a wish to check future recordings. Open Wishes to see what changed or stop looking.',
    },
  },
  {
    element: '#workspace-navigation a[href="#events"]',
    popover: {
      title: 'Filmed with friends?',
      description: 'Join a private event to find angles across cameras. Each person reviews their own clip and decides which seconds to share.',
    },
  },
];

const sample: DriveStep[] = [
  {
    element: '.sample-moment .cs-matte',
    popover: {
      title: 'Watch the parents',
      description: 'Play the countdown. Alex filmed the balloon, but the family is off camera. Listen for the pop or follow the captions.',
    },
  },
  {
    element: '.sample-moment .cs-marker-bar',
    popover: {
      title: 'Use the red mark',
      description: 'The red mark starts at the pop. Countershot compares nearby sounds across videos. The question is a note for you.',
    },
  },
  {
    element: '.sample-moment .solo-panel',
    popover: {
      title: 'Search Alex’s videos',
      description: 'Play or skip to search. If you agree to the search permission, check the box and choose “Search my library”. With a match, choose “Show both sides”.',
    },
  },
];

type TourProps = {
  kind: 'sample' | 'workspace';
  open: boolean;
  setOpen: (open: boolean) => void;
};

export function Tour({ kind, open, setOpen }: TourProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const button = trigger.current;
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
      popoverClass: 'cs-tour',
      stageRadius: 14,
      stagePadding: 4,
      overlayColor: '#121523',
      overlayOpacity: 0.62,
      onDestroyed: () => {
        if (!mounted) return;
        setOpen(false);
        requestAnimationFrame(() => button?.focus());
      },
    });
    tour.drive();
    return () => {
      mounted = false;
      tour.destroy();
    };
  }, [open, kind, setOpen]);

  return (
    <button type="button" className="tour-trigger" ref={trigger} aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      <Icon name="info" /> {kind === 'sample' ? 'Show me how' : 'Take a tour'}
    </button>
  );
}
