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
      description: 'You play Alex in a shared sample. Play the countdown and listen for the pop, or follow the captions.',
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
      description: 'Search for the pop and play both angles. Then visit Home to see what the agent found on its own.',
    },
  },
];

const agent: DriveStep[] = [
  {
    element: '.home-agent',
    popover: {
      title: 'A second pair of ears',
      description: 'You chose the pop. The sample agent also checks an earlier part of the countdown automatically. Open a discovery to hear both cameras in sync.',
    },
  },
  {
    element: '.home-wedding',
    popover: {
      title: 'A wish can wait',
      description: 'Open the wedding wish and play Jo to add a camera. Even with this tab closed, the agent can check for a match. Only Jo can share a clip.',
    },
  },
];

type TourProps = {
  kind: 'sample' | 'workspace' | 'agent';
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
      steps: { sample, workspace, agent }[kind],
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
          if (document.activeElement !== document.body && document.activeElement !== target) return;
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
