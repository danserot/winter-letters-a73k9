import story from './chapters.json' with { type: 'json' };

export const chapterSchedule = story.map(({ id, title, opensAt }) => ({ id, title, opensAt }));
export const illustrations = new Map(story.filter((chapter) => chapter.illustration)
  .map(({ id, illustration }) => [id, illustration]));

export const demoPhotos = [
  { id: 'childhood-photo', chapter: 1, alt: 'Демонстрационная иллюстрация зимнего домика', colors: ['#1c3547', '#375864', '#d5ad65'] },
  { id: 'photo-1', chapter: 4, alt: 'Демонстрационная иллюстрация домика в снегу', colors: ['#1c3547', '#375864', '#d5ad65'] },
  { id: 'photo-2', chapter: 4, alt: 'Демонстрационная иллюстрация дома под вечерним небом', colors: ['#35283f', '#906275', '#ecc48a'] },
  { id: 'photo-3', chapter: 4, alt: 'Демонстрационная иллюстрация заснеженного дома на рассвете', colors: ['#455a67', '#90a9af', '#f6d49c'] },
  { id: 'final-photo', chapter: 5, alt: 'Демонстрационная иллюстрация освещённого зимнего дома', colors: ['#2f2140', '#5e4362', '#f2b96d'] },
];

export function getChapterContent(chapter, preview) {
  const { letter, riddle, fragment } = story[chapter.id - 1];
  return {
    ...chapter,
    demo: Boolean(preview),
    letter,
    riddle,
    fragment,
    ...(chapter.id === 5 && {
      fragments: story.map((item) => item.fragment),
      completePhrase: 'Когда-то вы научили нас верить в чудеса, а теперь мы хотим создавать их для вас',
    }),
  };
}

export function renderDemoPhoto(photo) {
  const [sky, horizon, light] = photo.colors;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="${horizon}"/></linearGradient></defs>
  <path fill="url(#sky)" d="M0 0h800v520H0z"/>
  <circle cx="624" cy="118" r="38" fill="${light}"/>
  <path fill="#c3ccd1" d="M0 351Q142 297 344 358T800 332v188H0Z"/>
  <path fill="#edf0ee" d="M0 420q192-68 418-20t382-10v130H0Z"/>
  <g fill="#173d32"><path d="M67 347l76-147 76 147Zm93 10 63-119 63 119Zm455 2 61-150 61 150Zm79 18 50-109 50 109Z"/></g>
  <path fill="#702a37" d="M307 284h190v118H307z"/>
  <path fill="#372632" d="M276 290l125-93 129 93-15 17H291Z"/>
  <path fill="#e6ebe9" d="M277 289l124-96 129 95-12 7-118-80-115 83Z"/>
  <path fill="${light}" d="M333 317h38v43h-38zm103 0h38v43h-38z"/>
  <path stroke="#702a37" stroke-width="3" d="M352 317v43m-19-21h38m84-22v43m-19-21h38"/>
  <path fill="#422a33" d="M388 338h27v65h-27Z"/>
  <g fill="#f5ebdd" opacity=".75"><circle cx="120" cy="90" r="3"/><circle cx="276" cy="136" r="4"/><circle cx="465" cy="72" r="3"/><circle cx="730" cy="186" r="3"/><circle cx="570" cy="223" r="3"/></g>
</svg>`;
}
