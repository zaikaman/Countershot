// Only public editorial images and the two public countdown angles are served
// before admission. Never include account uploads or the meeting sample here.
export const landingMedia = {
  jump: '/entry-media/jump.webp',
  reaction: '/entry-media/reaction.webp',
  parents: '/entry-media/parents.webp',
  family: '/entry-media/family.webp',
  splash: '/entry-media/splash.webp',
  coast: '/entry-media/1516483638261-f4dbaf036963.jpg',
  sunset: '/entry-media/1511632765486-a01980e01a18.jpg',
  laugh: '/entry-media/1524250502761-1ac6f2e30d43.jpg',
  wide: '/entry-media/seat-02.mp4',
  near: '/entry-media/room-02.mp4',
};

// Map Vite's content-hashed account assets back to the stable visitor URLs.
export function landingAsset(name: string) {
  const match = /^([\w-]+?)-[\w-]+\.(webp|jpg|mp4)$/.exec(name);
  if (!match) return;
  return Object.values(landingMedia).find(url => {
    const [base, extension] = url.slice('/entry-media/'.length).split('.');
    return name.startsWith(base + '-') && match[2] === extension;
  });
}
