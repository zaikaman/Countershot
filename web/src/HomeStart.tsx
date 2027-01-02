import { Icon } from './Identity';
import type { Sprite } from './workspace';
import type { CountershotClient } from './client';
import { SampleVideos } from './SampleVideos';
import jump from './photos/jump.webp';
import reaction from './photos/reaction.webp';

export function HomeStart({ guest, sprite, client }: {
  guest: boolean;
  sprite: Sprite | undefined;
  client: CountershotClient;
}) {
  return (
    <>
      {sprite?.state === 'active' && !sprite.failed ? (
        <div className="home-sample">
          <SampleVideos client={client} />
          <a className="next-link" href="#recordings"><Icon name="plus" />Add my own videos</a>
        </div>
      ) : <section className="home-start">
        <div>
          <h2>Who caught the reaction?</h2>
          <p>{guest
            ? 'Add your event videos. You approve every clip before sharing.'
            : sprite?.held ? 'Add videos to your library now and compare them when checks resume.'
            : 'Add two videos of the same moment. We’ll line them up by sound.'}</p>
          <a className="cs-button" href="#recordings"><Icon name="plus" /> Add my videos</a>
          {sprite?.state === 'available' && <a className="next-link" href="#setup">Set up my Sprite</a>}
        </div>
        <div className="home-prints" aria-hidden="true">
          <img src={jump} alt="" />
          <img src={reaction} alt="" />
        </div>
      </section>}
      <section className="home-list">
        <h2>Filmed with others?</h2>
        <a href="#events">
          <Icon name="events" />
          <span>{guest ? 'View your events' : 'Start or join a private event'}
            <small>Find other angles with people who were there.</small>
          </span>
          <Icon name="arrow" />
        </a>
        {!guest && (
          <a href="#partner">
            <Icon name="partner" />
            <span>Connect with a friend<small>Ask each other for a specific moment.</small></span>
            <Icon name="arrow" />
          </a>
        )}
      </section>
    </>
  );
}
