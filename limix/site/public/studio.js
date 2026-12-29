'use strict';
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const icon = (name) => `<svg aria-hidden="true"><use href="/assets/icons.svg#${name}"/></svg>`;
const picture = (id) =>
  `<i aria-hidden="true" class="photo" style="--x:${(((id % 4) + 0.02) / 3.05) * 100}%;--cx:${(((id % 4) * 1.35 + 0.175) / 4.4) * 100}%;--mx:${(((id % 4) * 3 + 1) / 11) * 100}%;--y:${((Math.floor(id / 4) + 0.02) / 3.05) * 100}%"></i>`;
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem('limix.studio.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
};
function write(key, data) {
  try {
    localStorage.setItem('limix.studio.' + key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
let lang = read('language', 'vi') === 'en' ? 'en' : 'vi';
const t = (en, vi) => (lang === 'vi' ? vi : en);
const englishScenes = [
  [
    'Forest dragon',
    'A tiny red dragon opens its wings on a mossy stump. Push in through sunlit leaves as dew falls and birds call.',
  ],
  [
    'Tennis serve to space',
    'Track a tennis ball from a stadium serve through the clouds into orbit. Cut from roaring cheers to silence.',
  ],
  [
    'Midnight wok',
    'Two anime chefs toss noodles in a busy night market. Follow the rising flames and catch the hiss of oil.',
  ],
  [
    'Puppy in the meadow',
    'A golden retriever puppy chases a butterfly through summer flowers. Track at paw level in warm afternoon light.',
  ],
  [
    'Diner line at dawn',
    'A blue neon diner wakes up at dawn. Glide over wet asphalt toward the first customers as a coffee machine hisses.',
  ],
  [
    'Rainy-night bookshop',
    'Rain streaks a bookshop window. Drift past amber lamps to a reader slowly turning a page.',
  ],
  [
    'Talking banana',
    'A banana wearing sunglasses steps into a spotlight, taps the microphone and sings a jazz riff.',
  ],
  [
    'Santa’s fireside message',
    'Santa adjusts his glasses by a crackling fireplace and wishes the viewer a happy new year.',
  ],
  ['Neon dance', 'Follow a dancer through magenta light, circling in sync with a deep bass beat.'],
  [
    'Old film romance',
    'A couple in a silver-screen romance exchange a glance. Hold the frame as the piano falls quiet.',
  ],
  [
    'Cat on the beat',
    'A cat in a bright red hoodie dances on a wet street. Snap zoom to each paw on the beat.',
  ],
  [
    'Castle in the clouds',
    'Glide between rose-colored clouds to a floating castle at sunset. Airships sail past its golden towers.',
  ],
  [
    'Neon samurai',
    'A lone samurai turns on a rain-soaked Tokyo street. Neon streaks across the blade as traffic rushes past.',
  ],
  [
    'Alpine dawn',
    'Fly over the mountain ridge as dawn spills across the clouds and the valley below slowly comes into view.',
  ],
  ['Orbit', 'An astronaut reaches out in zero gravity. The camera drifts back until Earth fills the visor.'],
  [
    'Orange blossom',
    'Orbit an amber perfume bottle in a sunlit grove. A blossom falls and its reflection slides over the glass.',
  ],
];
const vietnameseScenes = [
  [
    'Rồng con trong rừng',
    'Một chú rồng đỏ tí hon xòe cánh trên gốc cây phủ rêu. Máy quay tiến qua vòm lá ngập nắng, giọt sương rơi giữa tiếng chim hót.',
  ],
  [
    'Cú giao bóng lên vũ trụ',
    'Bám theo quả bóng quần vợt từ sân đấu xuyên qua mây lên quỹ đạo. Tiếng reo hò bỗng tắt lịm.',
  ],
  [
    'Bếp khuya',
    'Hai đầu bếp hoạt hình đảo mì giữa khu chợ đêm nhộn nhịp. Máy quay theo ngọn lửa bùng lên trong tiếng dầu xèo xèo.',
  ],
  [
    'Cún con giữa đồng hoa',
    'Cún con lông vàng đuổi theo bướm giữa đồng hoa mùa hè. Máy quay lướt sát mặt cỏ trong nắng chiều.',
  ],
  [
    'Quán ăn lúc bình minh',
    'Quán ăn rực ánh đèn xanh thức giấc lúc bình minh. Lướt trên mặt đường ướt về phía những vị khách đầu tiên trong tiếng máy pha cà phê.',
  ],
  [
    'Hiệu sách đêm mưa',
    'Mưa chảy trên cửa kính hiệu sách. Máy quay lướt qua những ngọn đèn vàng tới người đọc đang chậm rãi lật sách.',
  ],
  [
    'Quả chuối biết nói',
    'Quả chuối đeo kính râm bước ra dưới ánh đèn sân khấu, gõ nhẹ vào micrô rồi hát một đoạn nhạc jazz.',
  ],
  [
    'Lời chúc bên lò sưởi',
    'Ông già Noel chỉnh kính bên lò sưởi tí tách rồi gửi lời chúc năm mới đến người xem.',
  ],
  ['Điệu nhảy dưới đèn màu', 'Theo chân vũ công qua luồng sáng tím hồng, xoay máy theo nhịp trầm dồn dập.'],
  [
    'Chuyện tình phim xưa',
    'Đôi tình nhân trên màn bạc trao nhau ánh nhìn. Giữ nguyên khung hình khi tiếng đàn dương cầm lắng xuống.',
  ],
  [
    'Mèo nhảy theo nhạc',
    'Chú mèo mặc áo đỏ nhảy trên con đường ướt. Máy quay phóng nhanh vào từng bước chân theo nhịp nhạc.',
  ],
  [
    'Lâu đài trên mây',
    'Lướt qua những đám mây hồng tới lâu đài lơ lửng giữa hoàng hôn. Khí cầu bay ngang những ngọn tháp vàng.',
  ],
  [
    'Kiếm sĩ trong đêm',
    'Một kiếm sĩ đơn độc quay lại giữa phố Tokyo dưới mưa. Ánh đèn phản chiếu trên lưỡi kiếm khi xe cộ vụt qua.',
  ],
  [
    'Bình minh trên núi',
    'Bay qua dãy núi khi nắng sớm tràn trên biển mây và thung lũng dần hiện ra bên dưới.',
  ],
  [
    'Quỹ đạo',
    'Phi hành gia vươn tay trong trạng thái không trọng lực. Máy quay lùi dần cho đến khi hình ảnh Trái Đất phủ đầy kính mũ.',
  ],
  [
    'Hoa cam',
    'Máy quay xoay quanh chai nước hoa màu hổ phách trong vườn ngập nắng. Một bông hoa rơi, bóng hoa lướt trên mặt kính.',
  ],
];
let scenes = t(englishScenes, vietnameseScenes);
const vietnameseLabels = {
  'AI Video': 'Video AI',
  'AI Image': 'Ảnh AI',
  'Text to Video': 'Văn bản → video',
  'Image to Video': 'Ảnh → video',
  'Video Editor': 'Chỉnh sửa video',
  'Video Extender': 'Kéo dài video',
  'Text to Image': 'Văn bản → ảnh',
  'Image to Image': 'Ảnh → ảnh',
  'AI Animation': 'Hoạt hình AI',
  'AI Video Editor': 'Chỉnh sửa video AI',
  'AI Video Extender': 'Kéo dài video AI',
  'AI Dance Generator': 'Tạo điệu nhảy AI',
  'Animate Old Photos': 'Hồi sinh ảnh cũ',
  'AI Cat Dance': 'Mèo nhảy múa',
  'Cartoon Video': 'Phim hoạt hình',
  'AI Dance Video': 'Video vũ đạo AI',
  'Product Video': 'Video sản phẩm',
  'Cinematic Video': 'Video điện ảnh',
  'Nature Video': 'Video thiên nhiên',
  'Elf on Camera': 'Yêu tinh Giáng sinh',
  'Santa on Camera': 'Ông già Noel',
  'Christmas Card': 'Thiệp Giáng sinh',
  'Cinematic Trailer': 'Đoạn phim giới thiệu',
  'Product Showcase': 'Giới thiệu sản phẩm',
  'Talking Avatar': 'Nhân vật trò chuyện',
  'Anime Scene': 'Cảnh hoạt hình Nhật',
  'Nature B-roll': 'Cảnh thiên nhiên',
  'Neon City': 'Phố đêm rực sáng',
  'Food Close-up': 'Cận cảnh món ăn',
  'Fantasy Landscape': 'Phong cảnh kỳ ảo',
  Cinema: 'Điện ảnh',
  Anime: 'Hoạt hình Nhật',
  Nature: 'Thiên nhiên',
  Product: 'Sản phẩm',
  Tool: 'Công cụ',
  Model: 'Mô hình',
  Effect: 'Hiệu ứng',
  '5s': '5 giây',
  '10s': '10 giây',
  '15s': '15 giây',
  Close: 'Đóng',
  Menu: 'Trình đơn',
  Language: 'Ngôn ngữ',
  Guide: 'Hướng dẫn',
  Sidebar: 'Thanh bên',
  'Add reference image': 'Thêm ảnh tham chiếu',
  'Remove image': 'Xóa ảnh',
  Prompt: 'Nội dung câu lệnh',
  Previous: 'Trước',
  Next: 'Tiếp',
  Delete: 'Xóa',
  Minimize: 'Thu gọn',
  Expand: 'Mở rộng',
};
const localLabel = (value) =>
  lang === 'vi' && Object.hasOwn(vietnameseLabels, value) ? vietnameseLabels[value] : value;
function translateSample(text) {
  const film = Object.values(filmPrompts).find(([, , a, b]) => a === text || b === text);
  if (film) return t(film[2], film[3]);
  const id = englishScenes.findIndex((item, i) => item[1] === text || vietnameseScenes[i][1] === text);
  return id < 0 ? text : scenes[id][1];
}
function localizedDraft(raw) {
  const [header, ...paragraphs] = raw.split('\n\n');
  const parts = header.split(' · ');
  if (parts.length < 4) return raw;
  let body = paragraphs.join('\n\n');
  const prefix = /^(Use the attached reference image\. |Dùng ảnh tham chiếu đính kèm\. )/;
  const intro = prefix.test(body)
    ? t('Use the attached reference image. ', 'Dùng ảnh tham chiếu đính kèm. ')
    : '';
  return parts.map(localLabel).join(' · ') + '\n\n' + intro + translateSample(body.replace(prefix, ''));
}

const models = [
  'Muse',
  'Seedance 2.6',
  'Muse Video 2',
  'Grok Imagine',
  'Seedance',
  'Kling 4.5',
  'HappyWan',
  'Wan 3.0',
  'Gemini Omni',
  'Kling 4.0',
  'Seedance 2.5',
  'Seedance 2.0',
];
const imageModels = ['GPT Image 2', 'Seedream', 'Nano Banana'];
const settings = {
  type: 'AI Video',
  mode: 'Text to Video',
  model: 'Muse',
  duration: '5s',
  quality: '480p',
  ratio: '16:9',
};
const isVideo = () => settings.type === 'AI Video';
const isReference = () => settings.mode.startsWith('Image');
const options = () => ({
  type: ['AI Video', 'AI Image'],
  mode: isVideo()
    ? ['Text to Video', 'Image to Video', 'Video Editor', 'Video Extender']
    : ['Text to Image', 'Image to Image'],
  model: isVideo() ? models : imageModels,
  duration: ['5s', '10s', '15s'],
  quality: isVideo() ? ['480p', '720p', '1080p'] : ['1K', '2K', '4K'],
  ratio: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
});
const trends = [
  ['AI Animation', 'Tools', 0],
  ['Meta Muse Video 2', 'Models', 1, 2],
  ['AI Video Editor', 'Tools', 2],
  ['AI Video Extender', 'Tools', 3],
  ['Kling 4.5', 'Models', 4, 5],
  ['Seedance 2.6', 'Models', 8, 1],
  ['AI Dance Generator', 'Effects', 8],
  ['Animate Old Photos', 'Effects', 9],
  ['HappyWan', 'Models', 5, 6],
  ['AI Cat Dance', 'Effects', 10],
  ['Text to Image', 'Tools', 11],
  ['Cartoon Video', 'Effects', 6],
];
const navGroups = [
  ['layers', 'AI Models', 'Mô hình AI', [1, 2, 3, 4].map((i) => [models[i], 'model', i])],
  [
    'scissors',
    'Video Tools',
    'Công cụ video',
    [
      ['AI Video Editor', 'preset', 2],
      ['AI Video Extender', 'preset', 3],
    ],
  ],
  [
    'image',
    'AI Image',
    'Hình ảnh AI',
    [
      ['Text to Image', 'mode', 11],
      ['Image to Image', 'mode', 15],
    ],
  ],
  [
    'wand-sparkles',
    'Video Effects',
    'Hiệu ứng video',
    [
      ['Elf on Camera', 'scene', 8],
      ['AI Animation', 'scene', 0],
      ['Santa on Camera', 'scene', 7],
      ['Christmas Card', 'scene', 11],
    ],
  ],
];
const dialog = $('dialog'),
  content = $('#content'),
  promptBox = $('#prompt');
let filter = 'All',
  reference = '',
  timer;
function clock() {
  const now = new Date(),
    year = now.getFullYear() + 1;
  const festive = now.getMonth() === 11;
  const banner = $('.promo button:first-child');
  const dateKey = now.toDateString() + lang;
  if (banner.dataset.date !== dateKey) {
    banner.dataset.date = dateKey;
    $('.year').hidden = !festive;
    if (festive) {
      delete banner.dataset.scene;
      banner.dataset.go = 'templates';
      $('.promo b').textContent = t('New Year collection', 'Bộ mẫu năm mới');
      $('.promo button:first-child > span:last-of-type').textContent = t('New Year in', 'Đếm ngược');
    } else {
      delete banner.dataset.go;
      banner.dataset.scene = String(
        Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000) % scenes.length,
      );
      $('.promo b').textContent = t('New ideas every day', 'Ý tưởng mỗi ngày');
      $('.promo button:first-child > span:last-of-type').textContent = t('Next idea in', 'Gợi ý mới sau');
    }
  }
  const left = Math.floor(
    ((festive ? new Date(year, 0, 1) : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) -
      now) /
      1000,
  );
  $('.year').textContent = year;
  $('time').innerHTML = [
    ...(festive ? [Math.floor(left / 86400) + t('d', ' ngày')] : []),
    Math.floor(left / 3600) % 24,
    Math.floor(left / 60) % 60,
    left % 60,
  ]
    .map((n) => `<span>${String(n).padStart(2, '0')}</span>`)
    .join(':');
}
function navigation() {
  const nav = (key, symbol, en, vi) =>
    `<button data-action="${key}" class="${key === 'home' ? 'active' : ''}" title="${t(en, vi)}">${icon(symbol)}<span>${t(en, vi)}</span></button>`;
  const home = nav('home', 'house', 'Home', 'Trang chủ'),
    create = nav('create', 'sparkles', 'Generate', 'Tạo lệnh'),
    history = nav('history', 'history', 'History', 'Lịch sử');
  $('#bottom').innerHTML =
    home +
    nav('explore', 'compass', 'Explore', 'Khám phá') +
    create +
    history +
    nav('account', 'user-round', 'Account', 'Tài khoản');
  $('#navigation').innerHTML =
    home +
    create +
    history +
    navGroups
      .map(
        ([symbol, en, vi, items], i) =>
          `<button data-group="${i}" title="${t(en, vi)}" aria-expanded="true">${icon(symbol)}<span>${t(en, vi)}</span>${icon('chevron-right')}</button><div class="group">${items
            .map(([label, action, id], j) => {
              const hot = (i === 0 && j > 1) || (i === 3 && j < 3);
              const thumb =
                i === 0
                  ? `<strong class="symbol">${['▥', '∞', '𝕏', '▥'][j]}</strong>`
                  : thumbnail(id, navImages[i][j]);
              return `<button data-${action}="${action === 'mode' ? label : id}">${thumb}${localLabel(label)}<em class="${hot ? 'hot' : ''}">${hot ? icon('flame') + t(' HOT', ' NỔI BẬT') : t('NEW', 'MỚI')}</em></button>`;
            })
            .join('')}</div>`,
      )
      .join('');
}
function renderOptions() {
  for (const key of ['type', 'mode', 'model']) {
    $('[data-choose=' + key + ']').innerHTML =
      (key === 'model' ? '<img alt="" src="/assets/limix.svg">' : '') +
      '<span>' +
      localLabel(settings[key]) +
      '</span>' +
      icon('chevron-down');
  }
  $('[data-choose=options]').innerHTML =
    [isVideo() ? settings.duration : '', settings.quality, settings.ratio]
      .filter(Boolean)
      .map(localLabel)
      .join(' · ') + icon('sliders-horizontal');
}
function renderTrending() {
  const categories = [
    ['All', 'Tất cả'],
    ['Models', 'Mô hình'],
    ['Effects', 'Hiệu ứng'],
    ['Tools', 'Công cụ'],
  ];
  $('#filters').innerHTML = categories
    .map(
      ([key, vi]) =>
        `<button class="${key === filter ? 'active' : ''}" data-filter="${key}">${t(key, vi)}</button>`,
    )
    .join('');
  $('#trends').innerHTML = [0, 1, 2, 3, 5, 4, 6, 7, 8, 9, 10, 11]
    .map((i) => {
      const [name, category, id] = trends[i];
      return filter === 'All' || category === filter
        ? `<button class="card" data-preset="${i}">${thumbnail(id, 'home/trending/' + trendingImages[i], `<small>${localLabel(category.slice(0, -1))}</small>`)}${localLabel(name)}</button>`
        : '';
    })
    .join('');
  $('#trends').scrollLeft = 0;
  requestAnimationFrame(syncArrows);
}
const filmPrompts = {
  'cine-01': [
    'Kitchen vlog',
    'Nhật ký vào bếp',
    'A woman smiles at the camera in a sunny kitchen, then steps back to reveal her ingredients.',
    'Cô gái cười với máy quay trong căn bếp đầy nắng rồi lùi lại để lộ nguyên liệu trên bàn.',
  ],
  'cine-02': [
    'Studio interview',
    'Phỏng vấn tại trường quay',
    'A talk show host turns toward the camera. Keep the city lights soft behind him.',
    'Người dẫn chương trình quay về phía máy quay. Đèn thành phố sau lưng anh mờ nhẹ.',
  ],
  'cine-03': [
    'The final bow',
    'Lời chào cuối',
    'A performer in red suspenders juggles oranges in warm light, then bows with a hand on his chest.',
    'Dưới ánh đèn vàng, người nghệ sĩ đeo dây quần đỏ tung hứng những quả cam rồi đặt tay lên ngực cúi chào.',
  ],
  'cine-04': [
    'Summer lemonade',
    'Ly nước mùa hè',
    'Follow pink lemonade pouring into a glass of ice and berries in slow motion.',
    'Máy quay bám theo dòng nước chanh hồng chảy chậm vào ly đá có quả mọng và bạc hà.',
  ],
  'aigc-01': [
    'A surprising guest',
    'Vị khách bất ngờ',
    'An elephant walks into a family dinner. Widen the shot to reveal the startled guests.',
    'Một chú voi bước vào phòng ăn dưới ánh đèn chùm. Máy quay lùi lại để lộ vẻ ngạc nhiên của cả gia đình.',
  ],
  'aigc-02': [
    'On the porch',
    'Chuyện bên hiên nhà',
    'An older man and a young woman chat on a porch. Hold a medium shot as they exchange a smile.',
    'Một ông lão trò chuyện cùng cô gái trẻ ngoài hiên nhà. Giữ trung cảnh khi hai người nhìn nhau mỉm cười.',
  ],
  'aigc-03': [
    'Twilight flight',
    'Chuyến bay lúc chạng vạng',
    'Track a white owl gliding between dark trees at dusk. Keep its wings sharp against the blue sky.',
    'Máy quay theo sát một con cú trắng lướt giữa những tán cây lúc chạng vạng. Đôi cánh nổi rõ trên nền trời xanh thẫm.',
  ],
  'aigc-04': [
    'Ducklings',
    'Đàn vịt con',
    'Follow a line of ducklings across a sunlit wooden floor at eye level.',
    'Đàn vịt con nối đuôi nhau trên sàn gỗ ngập nắng. Máy quay đặt ngang tầm mắt đàn vịt, tiếng chân lạch bạch khe khẽ.',
  ],
};
function filmText(file) {
  const [en, vi, a, b] = filmPrompts[file];
  return [t(en, vi), t(a, b)];
}
function gallery() {
  $('#footer-models').innerHTML =
    `<b>${t('Models', 'Mô hình')}</b>` +
    [1, 2, 5, 6, 3, 7, 8].map((id) => `<button data-model="${id}">${models[id]}</button>`).join('');

  $('#ideas').innerHTML = [1, 4, 5, 6, 7, 8, 9, 12]
    .map((id, i) => `<button data-scene="${id}">${thumbnail(id, promptImages[i])}${scenes[id][0]}</button>`)
    .join('');
  swapClips(
    $('#recent'),
    [1, 2, 5, 6, 3, 7, 8]
      .map(
        (id, i) =>
          `<button class="card" data-model="${id}">${clip([2, 5, 12, 11, 8, 9, 13][i], 'models/' + modelVideos[i])}${models[id]}</button>`,
      )
      .join(''),
  );
  swapClips(
    $('#samples'),
    [12, 15, 7, 2, 13, 4, 6, 11]
      .map(
        (id, i) =>
          `<button class="card" data-film="${sampleVideos[i]}">${clip(id, 'landing/videos/' + sampleVideos[i], `<span><b>${icon('sparkles')}${t('Use template', 'Dùng mẫu')}</b></span>`)}${filmText(sampleVideos[i])[0]}</button>`,
      )
      .join(''),
  );
  const aspects = [
    '9/16',
    '16/9',
    '1/1',
    '16/9',
    '9/16',
    '21/9',
    '9/16',
    '1/1',
    '16/9',
    '16/9',
    '9/16',
    '1/1',
  ];
  swapClips(
    $('#mosaic'),
    [12, 13, 3, 14, 2, 4, 8, 15, 11, 0, 7, 5]
      .map(
        (id, i) =>
          `<button style="--aspect:${aspects[i]}" data-film="${mosaicVideos[i]}">${clip(id, 'landing/videos/' + mosaicVideos[i])}<span>${filmText(mosaicVideos[i])[1]}<b>${icon('sparkles')}${t('Use this prompt', 'Dùng câu lệnh')} ↗</b></span></button>`,
      )
      .join(''),
  );
  swapClips($('#outro'), clip(5, 'landing/videos/aigc-02', '', true));
  $('#tools').innerHTML = [
    'Text to Video',
    'Image to Video',
    'Text to Image',
    'Image to Image',
    'Animate Old Photos',
    'AI Dance Video',
    'Product Video',
    'Cartoon Video',
    'Cinematic Video',
    'Nature Video',
  ]
    .map(
      (name, i) =>
        `<button ${i < 4 ? 'data-mode="' + name + '"' : 'data-scene="' + [9, 8, 15, 6, 12, 13][i - 4] + '"'}>${localLabel(name)} ›</button>`,
    )
    .join('');
}
function guide() {
  const steps = t(
    [
      [
        'Choose a scene',
        'Start from a template or write a short description of the subject and its surroundings.',
      ],
      [
        'Direct the shot',
        'Describe the movement and sound. Add a reference image to preview the composition locally.',
      ],
      ['Set the format', 'Choose a target model, aspect ratio, duration and resolution for your brief.'],
      [
        'Take it to your model',
        'Generate a prompt, then copy it into your AI tool. Attach the original image there if needed.',
      ],
    ],
    [
      ['Chọn cảnh', 'Chọn một mẫu hoặc mô tả chủ thể và bối cảnh.'],
      ['Chỉ đạo cảnh quay', 'Nêu chuyển động và âm thanh. Thêm ảnh tham chiếu để xem trước trên máy.'],
      ['Chọn định dạng', 'Đặt mô hình, tỉ lệ, thời lượng và độ phân giải mong muốn.'],
      ['Dùng câu lệnh', 'Tạo lệnh rồi sao chép sang công cụ AI của bạn. Đính kèm lại ảnh gốc nếu cần.'],
    ],
  );
  $('#steps').innerHTML = steps
    .map(([name, text], i) => `<article><b>${i + 1}</b><h4>${name}</h4><p>${text}</p></article>`)
    .join('');
  const articles = t(
    [
      [
        'Write a camera move',
        'Give the camera one path. “Glide from the neon sign down to the puddle” gives the shot a beginning and an end.',
      ],
      [
        'Keep a character consistent',
        'Name two details that should stay fixed, such as a red hoodie and round sunglasses. Repeat them in every shot.',
      ],
      [
        'Direct the sound',
        'Give the scene a background bed and one distinct sound. Try a quiet cafe with a single spoon tapping the cup.',
      ],
    ],
    [
      [
        'Mô tả chuyển động máy',
        'Chọn một đường đi rõ ràng. Ví dụ, máy quay lướt từ biển đèn neon xuống vũng nước trên đường.',
      ],
      [
        'Giữ nhân vật nhất quán',
        'Chọn hai đặc điểm dễ nhận ra như áo khoác đỏ và kính tròn rồi nhắc lại trong từng cảnh.',
      ],
      [
        'Chỉ dẫn âm thanh',
        'Kết hợp âm nền và một âm thanh nổi bật, chẳng hạn tiếng thìa chạm cốc trong quán cà phê yên tĩnh.',
      ],
    ],
  );
  $('#articles').innerHTML = [articles[1], articles[2], articles[0]]
    .map(
      ([name, text], i) =>
        `<article><button data-article="${i}">${thumbnail([4, 10, 5][i], ['blog/front-row-ai-video', 'blog/gemini-omni-pricing', 'blog/how-to-use-grok-imagine'][i], '', 'jpg')}<small>${t('Tutorial', 'Hướng dẫn')} · ${t('Prompt tips', 'Mẹo viết lệnh')}</small><h4>${name}</h4><p>${text}</p></button></article>`,
    )
    .join('');
  const questions = t(
    [
      [
        'What does Generate produce?',
        'A text prompt with your chosen settings. Use it in a separate AI service to render video or images. This studio does not charge credits.',
      ],
      [
        'Where are my drafts stored?',
        'History stores up to 30 prompts in this browser. Delete individual entries in History. Clearing site data removes them all.',
      ],
      [
        'Are reference images uploaded?',
        'No. The image preview stays in this tab. Your exported prompt tells the model to use a reference. Attach it separately in the rendering tool.',
      ],
      [
        'Can I use every combination of settings?',
        'These are planning options. Check which durations and output sizes your provider supports.',
      ],
      [
        'Do I need an account?',
        'You can draft prompts without signing in. Registration creates a separate Limix Studio account.',
      ],
    ],
    [
      [
        'Nút Tạo lệnh cho kết quả gì?',
        'Bạn nhận được văn bản kèm thông số để dán vào dịch vụ AI tạo video hoặc ảnh. Trang này không trừ tín dụng.',
      ],
      [
        'Bản nháp lưu ở đâu?',
        'Trình duyệt lưu tối đa 30 câu lệnh. Bạn có thể xóa từng mục trong Lịch sử hoặc xóa dữ liệu trang để xóa tất cả.',
      ],
      [
        'Ảnh tham chiếu có được tải lên không?',
        'Ảnh chỉ hiển thị trong thẻ này. Hãy đính kèm lại ảnh khi dùng câu lệnh ở dịch vụ tạo ảnh hoặc video.',
      ],
      [
        'Mô hình có hỗ trợ mọi thông số không?',
        'Đây là thông số dự kiến. Hãy kiểm tra giới hạn của nhà cung cấp khi sử dụng.',
      ],
      [
        'Tôi có cần đăng ký không?',
        'Bạn có thể soạn câu lệnh ngay. Bạn có thể đăng ký tài khoản riêng cho Limix Studio.',
      ],
    ],
  );
  questions.push(
    [
      t('Can I plan a scene with sound?', 'Tôi có thể thêm âm thanh vào câu lệnh không?'),
      t(
        'In Generate, enable audio and describe the voice, dialogue and background sounds.',
        'Trong Tạo lệnh, bật âm thanh rồi mô tả giọng nói, lời thoại và âm nền. Hãy chọn công cụ tạo video có hỗ trợ âm thanh.',
      ),
    ],
    [
      t('How do I adapt a template?', 'Làm sao để tùy chỉnh mẫu?'),
      t(
        'Select a clip in the gallery. Change the subject or camera move in the editor.',
        'Chọn một đoạn phim trong Thư viện ý tưởng. Thay chủ thể hoặc chuyển động máy quay trong ô soạn thảo rồi bấm Tạo lệnh.',
      ),
    ],
    [
      t('Can I plan vertical videos?', 'Có thể soạn lệnh cho video dọc không?'),
      t(
        'Choose 9:16 in output settings and keep important details near the center of the frame.',
        'Chọn tỉ lệ 9:16 trong phần Đầu ra. Mô tả chủ thể ở gần giữa khung hình để tránh bị cắt ở hai bên.',
      ),
    ],
    [
      t('When can I download Limix Studio?', 'Khi nào có thể tải Limix Studio?'),
      t(
        'The desktop installer has not been released. You can use the web editor now.',
        'Bộ cài máy tính chưa phát hành. Bạn có thể dùng trình soạn lệnh trên web ngay bây giờ.',
      ),
    ],
  );
  $('#faq').innerHTML = questions
    .map(
      ([q, a]) => `<details name="faq"><summary>${q}${icon('chevron-down')}</summary><p>${a}</p></details>`,
    )
    .join('');
}
let showcaseIndex = 0;
function showcase(active = showcaseIndex) {
  const showcaseTabs = [
    {
      file: 'cine-03',
      fallback: 12,
      label: t('Photoreal Motion', 'Chuyển động chân thực'),
      title: t('Lifelike motion', 'Chuyển động như thật'),
      subtitle: t('Natural light and subtle gestures', 'Ánh sáng tự nhiên, cử chỉ tinh tế'),
      body: t(
        'Describe how the performer lowers his gaze and rests a hand on his chest. Add the warm glow of the lights behind him and a slow camera move to draw attention to his expression.',
        'Mô tả cách người nghệ sĩ cúi đầu và đặt tay lên ngực. Thêm ánh đèn vàng ấm phía sau và cho máy quay từ từ tiến lại gần để làm nổi bật nét mặt của anh.',
      ),
    },
    {
      file: 'aigc-01',
      fallback: 2,
      label: t('Any Style', 'Mọi phong cách'),
      title: t('Explore visual styles', 'Đa dạng phong cách hình ảnh'),
      subtitle: t('From anime to photorealism and 3D', 'Từ hoạt hình Nhật Bản đến hình ảnh chân thực và 3D'),
      body: t(
        'Imagine an elephant joining a family dinner. Try the same scene as a film, a clay animation or pixel art. Add a reference photo to guide the colors and textures throughout the shot.',
        'Hãy tưởng tượng một chú voi xuất hiện giữa bữa tối gia đình. Thử kể lại cảnh này bằng chất phim điện ảnh, hoạt hình đất sét hay đồ họa pixel. Dùng ảnh tham chiếu để giữ màu sắc và chất liệu nhất quán suốt cảnh quay.',
      ),
    },
    {
      file: 'aigc-02',
      fallback: 13,
      label: t('Every Use Case', 'Mọi nhu cầu'),
      title: t('A scene for every purpose', 'Video cho từng mục đích'),
      subtitle: t(
        'Ads, social posts, films and product demos',
        'Quảng cáo, mạng xã hội, phim và giới thiệu sản phẩm',
      ),
      body: t(
        'For a product ad, focus on a detail that sets it apart. For a looping social clip, match the final movement to the opening frame so the action repeats smoothly.',
        'Với video quảng cáo, hãy chọn góc quay cận cảnh để làm nổi bật một chi tiết của sản phẩm. Với video ngắn trên mạng xã hội, hãy nối chuyển động cuối với khung hình đầu để tạo vòng lặp mượt mà.',
      ),
    },
    {
      file: 'aigc-03',
      fallback: 15,
      label: t('Every Top Model', 'Các mô hình hàng đầu'),
      title: t('One prompt, many models', 'Một câu lệnh, nhiều mô hình'),
      subtitle: 'Seedance, Kling, Wan, Grok, Gemini, Meta',
      body: t(
        'Keep the subject, light and camera movement the same. Copy your prompt into different video tools to compare how each model interprets the scene.',
        'Giữ nguyên mô tả chủ thể, ánh sáng và chuyển động máy quay. Sao chép câu lệnh vào các công cụ tạo video để so sánh cách từng mô hình thể hiện cùng một cảnh.',
      ),
    },
  ];
  showcaseIndex = active;
  const tab = showcaseTabs[active];
  const controls = $('#styles');
  showcaseTabs.forEach(({ label }, i) => {
    const button = controls.children[i] || controls.appendChild(document.createElement('button'));
    button.dataset.style = i;
    button.textContent = label;
    button.classList.toggle('active', active === i);
    button.setAttribute('aria-pressed', active === i);
    button.setAttribute('aria-controls', 'showcase');
  });
  swapClips(
    $('#showcase'),
    clip(tab.fallback, 'landing/videos/' + tab.file) +
      `<div><h3>${tab.title}</h3><div class="showcase-accent">${tab.subtitle}</div><p>${tab.body}</p><button data-action="create" class="gradient">${t('Start creating', 'Bắt đầu sáng tạo')}</button></div>`,
  );
}
function render() {
  document.documentElement.lang = lang;
  document.title = t('Limix Media · AI Video Prompt Studio', 'Limix Media · Soạn lệnh tạo video AI');
  $('meta[name=description]').content = t(
    'Plan scenes with Limix Media and save your prompts in this browser.',
    'Lên ý tưởng hình ảnh và video cùng Limix Media, lưu câu lệnh ngay trên trình duyệt.',
  );
  scenes = t(englishScenes, vietnameseScenes);
  promptBox.value = translateSample(promptBox.value);
  $$('[aria-label]').forEach((el) => {
    el.dataset.label ??= el.getAttribute('aria-label');
    el.setAttribute('aria-label', localLabel(el.dataset.label));
  });
  $$('[data-en]').forEach((el) => (el.textContent = el.dataset[lang]));
  promptBox.placeholder = t('Type your idea, then click Generate...', 'Nhập ý tưởng rồi chọn Tạo lệnh...');
  clock();
  navigation();
  renderOptions();
  gallery();
  renderTrending();
  guide();
  featureSections();
  showcase();
}

function modal(title, markup) {
  $('dialog h3').textContent = title;
  content.innerHTML = markup;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function notify(message) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('#toast').hidden = true), 3200);
}
function drawer(open) {
  document.body.classList.toggle('drawer', open);
  $('.shade').hidden = !open;
  $('.viewport').inert = open;
  $('#bottom').inert = open;
}
function go(id) {
  if (id === 'tai-ve') return actions.downloads();
  drawer(false);
  dialog.close();
  $('#' + id).scrollIntoView({ block: 'start' });
}
function edit() {
  go('home');
  const editor = $('#editor');
  editor.scrollIntoView({ block: 'center', behavior: 'smooth' });
  editor.classList.remove('editor-focus');
  requestAnimationFrame(() => editor.classList.add('editor-focus'));
  clearTimeout(edit.focusTimer);
  edit.focusTimer = setTimeout(() => editor.classList.remove('editor-focus'), 1100);
  promptBox.focus({ preventScroll: true });
}
function setOption(key, value) {
  if (key === 'type' && settings.type !== value) {
    settings.type = value;
    settings.mode = options().mode[reference ? 1 : 0];
    settings.model = options().model[0];
    settings.quality = options().quality[0];
  } else settings[key] = value;
  if (key === 'mode' && value.startsWith('Text')) clearImage();
  renderOptions();
}
function choose(key) {
  const labels = {
    mode: t('Input', 'Đầu vào'),
    model: t('Target model', 'Mô hình dự kiến'),
    type: t('Media', 'Loại nội dung'),
    duration: t('Duration', 'Thời lượng'),
    quality: t('Resolution', 'Độ phân giải'),
    ratio: t('Aspect ratio', 'Tỉ lệ'),
  };
  if (key === 'options') {
    const fields = isVideo() ? ['duration', 'quality', 'ratio'] : ['quality', 'ratio'];
    modal(
      t('Output settings', 'Cài đặt đầu ra'),
      fields
        .map(
          (k) =>
            `<label>${labels[k]}<select data-key="${k}">${options()
              [k].map(
                (item) =>
                  `<option value="${item}" ${item === settings[k] ? 'selected' : ''}>${localLabel(item)}</option>`,
              )
              .join('')}</select></label>`,
        )
        .join('') + `<button class="gradient" data-action="close">${t('Done', 'Xong')}</button>`,
    );
  } else
    modal(
      labels[key],
      options()
        [key].map(
          (item) =>
            `<button data-pick="${key}" data-value="${item}" class="${settings[key] === item ? 'selected' : ''}">${localLabel(item)}</button>`,
        )
        .join(''),
    );
  positionMenu(key);
}
function clearImage() {
  if (reference) URL.revokeObjectURL(reference);
  reference = '';
  $('#file').value = '';
  $('#add').style.backgroundImage = '';
  $('#add svg').style.visibility = '';
  $('[data-action=remove]').hidden = true;
}
function attach(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024)
    return notify(t('Choose a JPG, PNG or WebP up to 12 MB.', 'Chọn JPG, PNG hoặc WebP tối đa 12 MB.'));
  clearImage();
  const url = URL.createObjectURL(file);
  reference = url;
  const preview = new Image();
  preview.onerror = () => {
    if (reference === url) {
      clearImage();
      notify(t('Invalid image', 'Ảnh không hợp lệ'));
    }
  };
  preview.onload = () => {
    if (reference !== url) return;
    $('#add').style.backgroundImage = 'url(' + url + ')';
    $('#add svg').style.visibility = 'hidden';
    $('[data-action=remove]').hidden = false;
    setOption('mode', options().mode[1]);
  };
  preview.src = url;
}
function saved() {
  const rows = read('history', []);
  return Array.isArray(rows) ? rows.filter((item) => typeof item === 'string').slice(0, 30) : [];
}
function generate() {
  const text = promptBox.value.trim();
  if (!text) {
    edit();
    return notify(t('Describe your scene first.', 'Hãy mô tả cảnh trước.'));
  }
  if (isReference() && !reference)
    return notify(t('Add a reference image with +.', 'Hãy thêm ảnh bằng nút +.'));
  const brief = [
    settings.model,
    settings.mode,
    ...(isVideo() ? [settings.duration] : []),
    settings.quality,
    settings.ratio,
  ].join(' · ');
  const prefix = reference ? t('Use the attached reference image. ', 'Dùng ảnh tham chiếu đính kèm. ') : '';
  const output = brief + '\n\n' + prefix + text;
  const stored = write('history', [output, ...saved().filter((item) => item !== output)].slice(0, 30));
  modal(
    t('Your prompt', 'Câu lệnh của bạn'),
    `<div class="result"></div><p>${t('Copy this brief into your AI tool to render.', 'Sao chép câu lệnh sang công cụ AI để tạo sản phẩm.')} ${reference ? t('Attach the image again there.', 'Đính kèm lại ảnh ở đó.') : ''}</p><small>${stored ? t('Saved in this browser.', 'Đã lưu trên trình duyệt này.') : t('Storage unavailable. Copy before closing.', 'Không thể lưu. Hãy sao chép trước khi đóng.')}</small><button class="gradient" data-action="copy">${icon('copy')} ${t('Copy prompt', 'Sao chép câu lệnh')}</button><button data-action="export">${t('Download TXT', 'Tải tệp TXT')}</button>`,
  );
  $('.result').textContent = localizedDraft(output);
}
function historyList() {
  const rows = saved();
  modal(
    t('History', 'Lịch sử'),
    rows.length
      ? rows
          .map(
            (_, i) =>
              `<div class="entry"><button data-restore="${i}"></button><button data-delete="${i}" aria-label="${localLabel('Delete')}">${icon('trash-2')}</button></div>`,
          )
          .join('')
      : `<p>${t('Your saved prompts will appear here on this device.', 'Câu lệnh đã lưu trên thiết bị này sẽ xuất hiện tại đây.')}</p>`,
  );
  $$('[data-restore]').forEach((el, i) => (el.textContent = localizedDraft(rows[i])));
}
function restore(i) {
  const row = saved()[i];
  if (!row) return historyList();
  const [brief, ...text] = row.split('\n\n');
  const [model, mode, ...fields] = brief.split(' · ');
  clearImage();
  setOption('type', mode.endsWith('Image') ? 'AI Image' : 'AI Video');
  const values = { model, mode, ratio: fields.pop(), quality: fields.pop(), duration: fields.pop() };
  for (const [key, value] of Object.entries(values))
    if (options()[key].includes(value)) setOption(key, value);
  promptBox.value = translateSample(
    text.join('\n\n').replace(/^(Use the attached reference image\. |Dùng ảnh tham chiếu đính kèm\. )/, ''),
  );
  edit();
}
function scene(id) {
  promptBox.value = scenes[id][1];
  edit();
}
function preset(index) {
  const [label, , id, model] = trends[index];
  setOption('type', index === 10 ? 'AI Image' : 'AI Video');
  setOption('mode', index === 2 || index === 3 ? label.slice(3) : options().mode[reference ? 1 : 0]);
  if (model) setOption('model', models[model]);
  scene(id);
}
function openGenerate() {
  $('#home').hidden = true;
  $('main').scrollTo({ top: 0, behavior: 'instant' });
  $('#generate').hidden = false;
  $('main').classList.add('generating');
  $$('#navigation [data-action]').forEach((button) =>
    button.classList.toggle('active', button.dataset.action === 'create'),
  );
  const box = $('#generatePrompt');
  if (!box.value) box.value = promptBox.value;
  box.dispatchEvent(new Event('input'));
  box.focus();
}
function closeGenerate() {
  $('#generate').hidden = true;
  $('#home').hidden = false;
  $('main').classList.remove('generating');
  navigation();
}
function generateWorkspace() {
  const box = $('#generatePrompt');
  const text = box.value.trim();
  if (!text) {
    box.focus();
    return notify(t('Describe your scene first.', 'Hãy mô tả cảnh trước.'));
  }
  const output = ['Seedance 2.6 · Văn bản → video · 5 giây · 720p · 16:9', '', text].join('\n');
  $('#generateEmpty').hidden = true;
  $('#generatePreview').hidden = false;
  $('#generatePreview').textContent = output;
  write('history', [output, ...saved().filter((item) => item !== output)].slice(0, 30));
}
function workspaceModel() {
  modal(
    t('Video model', 'Mô hình video'),
    `<div class="workspace-picker">${[
      ['Seedance 2.6', 'Fast multi-shot video'],
      ['Muse Video 2', 'Native audio and cinematic motion'],
      ['Kling 4.5', 'High detail and stereo audio'],
      ['Grok Imagine', 'Talking clips and effects'],
    ]
      .map(
        ([name, note]) =>
          `<button data-workpick="model" data-value="${name}"><b>${name}</b><small>${t(note, 'Mô hình video AI')}</small></button>`,
      )
      .join('')}</div>`,
  );
}
function workspaceOutput() {
  modal(
    t('Output settings', 'Thông số đầu ra'),
    `<div class="workspace-picker">${['16:9 · 720p · 5s', '16:9 · 1080p · 5s', '9:16 · 720p · 5s', '1:1 · 720p · 5s'].map((value) => `<button data-workpick="output" data-value="${value}"><b>${value}</b><small>${t('Video format and duration', 'Tỷ lệ, độ phân giải và thời lượng')}</small></button>`).join('')}</div>`,
  );
}
function toggleWorkspaceAudio() {
  const button = $('[data-action="toggleAudio"]');
  button.classList.toggle('active');
  button.textContent = button.classList.contains('active') ? '🔊' : '🔇';
}
function showNews() {
  modal(
    t('What’s new', 'Có gì mới'),
    `<div class="news-popup"><aside><button class="selected">• ${t('Prompt workspace', 'Không gian soạn lệnh')}<small>${t('Today', 'Hôm nay')}</small></button><button>• ${t('Vietnamese interface', 'Giao diện tiếng Việt')}<small>29/12/2026</small></button><button>• ${t('Self-hosted media', 'Ảnh và video trên hosting riêng')}<small>29/12/2026</small></button><button>• ${t('Google and email accounts', 'Tài khoản Google và email')}<small>29/12/2026</small></button></aside><div class="news-detail"><div class="news-mosaic"><img src="/media/effects/fruit-talking-banana.webp" alt=""><img src="/media/models/kling-4-5-diner.webp" alt=""><img src="/media/effects/santa-message.webp" alt=""><img src="/media/models/seedance-2-5-vertical.webp" alt=""><img src="/media/models/happywan-bookshop.webp" alt=""><img src="/media/models/grok-imagine-barista.webp" alt=""></div><h4>${t('Prompt workspace for Limix Studio', 'Không gian soạn lệnh cho Limix Studio')}</h4><p>${t('Open Generate to write a prompt, choose output settings and keep the result in your browser history.', 'Mở Tạo lệnh để viết câu lệnh, chọn thông số đầu ra và lưu kết quả vào Lịch sử trên trình duyệt.')}</p><button class="gradient" data-action="create">${t('Open prompt workspace', 'Mở không gian soạn lệnh')} →</button></div></div>`,
  );
}
const actions = {
  downloads: () => {
    const fragment = $('#tai-ve').content.cloneNode(true);
    fragment.querySelectorAll('[data-en]').forEach((el) => (el.textContent = el.dataset[lang]));
    const title = fragment.querySelector('h2');
    modal(title.textContent, '');
    title.remove();
    content.append(fragment);
  },
  guides: () =>
    modal(
      t('All guides', 'Tất cả bài viết'),
      $$('#articles h4')
        .map((h, i) => `<button data-article="${i}">${h.textContent} →</button>`)
        .join(''),
    ),
  create: openGenerate,
  explore: () => go('gallery'),
  history: historyList,
  generate,
  generateWorkspace,
  workspaceModel,
  workspaceOutput,
  toggleAudio: toggleWorkspaceAudio,
  copyGenerate: () => navigator.clipboard.writeText($('#generatePreview').textContent),
  clearGenerate: () => {
    $('#generatePrompt').value = '';
    $('#generatePrompt').dispatchEvent(new Event('input'));
  },
  account: () => window.openStudioAccount(),
  news: showNews,
  home: closeGenerate,
  language: () =>
    modal(
      t('Language', 'Ngôn ngữ'),
      `<button data-lang="vi">Tiếng Việt</button><button data-lang="en">${t('English', 'Tiếng Anh')}</button>`,
    ),
  dismiss: () => {
    $('.promo').hidden = true;
    write('dismissed', new Date().getFullYear());
  },
  fold: () => {
    const mini = $('.bonus').classList.toggle('mini');
    const btn = $('[data-action=fold]');
    btn.dataset.label = mini ? 'Expand' : 'Minimize';
    btn.setAttribute('aria-label', localLabel(btn.dataset.label));
  },
  hideGift: () => {
    $('.bonus').hidden = true;
    write('hideGift', true);
  },
  surprise: () => scene(Math.floor(Math.random() * scenes.length)),
  menu: () => drawer(true),
  collapse: () => {
    if (innerWidth < 768) return drawer(false);
    document.body.classList.toggle('compact');
    $('[data-action=collapse]').innerHTML = icon(
      document.body.classList.contains('compact') ? 'panel-left-open' : 'panel-left-close',
    );
  },
  mcp: () =>
    modal(
      'MCP',
      `<p>${t('Use Model Context Protocol tools in the desktop app. Review the permissions of each server before connecting it.', 'Dùng công cụ MCP trong ứng dụng máy tính. Kiểm tra quyền của từng máy chủ trước khi kết nối.')}</p><button data-go="tai-ve" class="gradient">${t('Download desktop app', 'Tải ứng dụng')}</button><a href="https://github.com/leomieo/limix-bot">GitHub ↗</a>`,
    ),
  close: () => dialog.close(),
  upload: () => $('#file').click(),
  remove: () => {
    clearImage();
    if (isReference()) setOption('mode', options().mode[0]);
  },
  copy: async () => {
    try {
      await navigator.clipboard.writeText($('.result').textContent);
      $('[data-action=copy]').textContent = t('Copied ✓', 'Đã sao chép ✓');
    } catch {
      const r = document.createRange();
      r.selectNodeContents($('.result'));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      $('[data-action=copy]').textContent = t('Select Copy on your device', 'Chọn Sao chép trên thiết bị');
    }
  },
  export: () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([$('.result').textContent], { type: 'text/plain;charset=utf-8' }),
    );
    link.download = 'limix-prompt.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  },
};
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (button.closest('aside') && !d.group) drawer(false);
  if (d.action && actions[d.action]) return actions[d.action]();
  if (d.article) {
    const article = $$('#articles article')[+d.article];
    const file = ['cine-03', 'aigc-02', 'aigc-03'][+d.article];
    return modal(
      article.querySelector('h4').textContent,
      `<p>${article.querySelector('p').textContent}</p><h4>${t('Try this shot', 'Thử với cảnh này')}</h4><p>${filmText(file)[1]}</p><button class="gradient" data-film="${file}">${t('Use this prompt', 'Dùng câu lệnh')} →</button>`,
    );
  }
  if (d.workpick) {
    if (d.workpick === 'model') $('#workspaceModelName').textContent = d.value;
    if (d.workpick === 'output') $('#workspaceOutputName').textContent = d.value;
    return dialog.close();
  }
  if (d.generateExample) {
    $('#generatePrompt').value = d.generateExample;
    $('#generatePrompt').dispatchEvent(new Event('input'));
    return;
  }
  if (d.go) return go(d.go);
  if (d.lang) {
    lang = d.lang;
    write('language', lang);
    render();
    return dialog.close();
  }
  if (d.group) {
    if (document.body.classList.contains('compact') && innerWidth >= 768) {
      document.body.classList.remove('compact');
      $('[data-action=collapse]').innerHTML = icon('panel-left-close');
      return;
    }
    const group = button.nextElementSibling;
    group.hidden = !group.hidden;
    button.setAttribute('aria-expanded', String(!group.hidden));
    return;
  }
  if (d.filter) {
    filter = d.filter;
    return renderTrending();
  }
  if (d.slide) {
    const row = button.closest('section').querySelector('.row');
    row.scrollBy({ left: Number(d.slide) * (row.firstElementChild.offsetWidth + 12), behavior: 'smooth' });
    return;
  }
  if (d.style) return showcase(+d.style);
  if (d.choose) return choose(d.choose);
  if (d.pick) {
    setOption(d.pick, d.value);
    return dialog.close();
  }
  if (d.film && Object.hasOwn(filmPrompts, d.film)) {
    setOption('type', 'AI Video');
    setOption('mode', 'Text to Video');
    promptBox.value = filmText(d.film)[1];
    return edit();
  }
  if (d.scene) return scene(+d.scene);
  if (d.preset) return preset(+d.preset);
  if (d.model) {
    setOption('type', 'AI Video');
    setOption('model', models[d.model]);
    return edit();
  }
  if (d.mode) {
    setOption('type', d.mode.endsWith('Image') ? 'AI Image' : 'AI Video');
    setOption('mode', d.mode);
    return edit();
  }
  if (d.restore) return restore(+d.restore);
  if (d.delete) {
    write(
      'history',
      saved().filter((_, i) => i !== +d.delete),
    );
    historyList();
  }
});
content.addEventListener('change', (e) => {
  if (e.target.dataset.key) setOption(e.target.dataset.key, e.target.value);
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
});
$('.shade').onclick = () => drawer(false);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') drawer(false);
});
window.addEventListener('resize', () => {
  if (innerWidth >= 768) drawer(false);
});
$('#file').onchange = (e) => attach(e.target.files[0]);

$('#generatePrompt').addEventListener('input', () => {
  $('#generateCount').textContent = $('#generatePrompt').value.length + '/6000';
});

$('#editor').ondragover = (e) => e.preventDefault();
$('#editor').ondrop = (e) => {
  e.preventDefault();
  attach(e.dataTransfer.files[0]);
};
promptBox.onpaste = (e) => {
  if (e.clipboardData.files.length) {
    e.preventDefault();
    attach(e.clipboardData.files[0]);
  }
};
promptBox.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') generate();
};
$$('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
function syncArrows() {
  for (const row of $$('.heading + .row')) {
    const arrows = row.previousElementSibling.querySelector('.arrows');
    if (!arrows) continue;
    arrows.firstElementChild.hidden = row.scrollLeft < 1;
    arrows.lastElementChild.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
  }
}
const rowObserver = new ResizeObserver(syncArrows);
$$('.heading + .row').forEach((row) => {
  row.addEventListener('scroll', syncArrows, { passive: true });
  rowObserver.observe(row);
});
$$('.arrows').forEach(
  (el) =>
    (el.innerHTML = `<button data-slide="-1" aria-label="Previous">${icon('chevron-left')}</button><button data-slide="1" aria-label="Next">${icon('chevron-right')}</button>`),
);
$('.promo').hidden = read('dismissed') === new Date().getFullYear();
$('.bonus').hidden = read('hideGift', false);
setInterval(clock, 1000);
render();
function followHash() {
  const id = location.hash.slice(1);
  if (
    [
      'tai-ve',
      'tinh-nang',
      'ky-nang',
      'hoi-dap',
      'cach-dung',
      'templates',
      'gallery',
      'home',
      'guides',
    ].includes(id)
  )
    go(id);
}
window.addEventListener('hashchange', followHash);
if (location.hash) document.fonts.ready.then(followHash);

const flyout = $('#flyout');
let hideTimer;
function closeFlyout() {
  clearTimeout(hideTimer);
  flyout.hidden = true;
  $$('.peek').forEach((button) => button.classList.remove('peek'));
}
function scheduleClose() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(closeFlyout, 185);
}
function showFlyout(button) {
  if (innerWidth < 768 || !matchMedia('(hover:hover)').matches) return;
  closeFlyout();
  button.classList.add('peek');
  const index = Number(button.dataset.group);
  const [, en, vi, items] = navGroups[index];
  const section = (title, links) => `<h4>${title}</h4><div>${links.join('')}</div>`;
  const badge = (hot) =>
    `<em class="${hot ? 'hot' : ''}">${hot ? t('HOT', 'NỔI BẬT') : t('NEW', 'MỚI')}</em>`;
  const modelLink = (id, brand, description) =>
    `<button data-model="${id}"><strong class="symbol">${id === 2 ? '∞' : id === 3 ? '𝕏' : brand === 'ByteDance' ? '▥' : brand[0]}</strong><span>${models[id]}<small>${brand} · ${description}</small></span>${[1, 2, 3, 4, 5, 6].includes(id) ? badge([3, 4].includes(id)) : ''}</button>`;
  if (index === 0) {
    flyout.innerHTML =
      `<h3>${t('AI Video Models', 'Mô hình video AI')}</h3>` +
      section(t('Video models', 'Mô hình video'), [
        modelLink(2, 'Meta', t('Multi-scene video and audio', 'Video nhiều cảnh có âm thanh')),
        modelLink(5, 'Kuaishou', t('Dialogue and HD video', 'Hội thoại và video độ nét cao')),
        modelLink(6, 'Alibaba', t('Sequences with sound', 'Chuỗi cảnh kèm âm thanh')),
        modelLink(8, 'Google', t('Dialogue and music', 'Lời thoại và âm nhạc')),
        modelLink(9, 'Kuaishou', t('Wide shots with stereo', 'Cảnh rộng với âm thanh nổi')),
        modelLink(7, 'Alibaba', t('Video with native sound', 'Video có âm thanh đồng bộ')),
        modelLink(3, 'xAI', t('Realistic motion and speech', 'Chuyển động và lời thoại tự nhiên')),
      ]) +
      section('Seedance', [
        modelLink(4, 'ByteDance', t('Compare versions', 'So sánh các phiên bản')),
        modelLink(1, 'ByteDance', t('Dynamic scenes', 'Chuyển động linh hoạt')),
        modelLink(10, 'ByteDance', t('Video with audio', 'Video có âm thanh')),
        modelLink(11, 'ByteDance', t('Cinema style', 'Phong cách điện ảnh')),
      ]);
  } else {
    const rows = items.map(
      ([label, action, id], j) =>
        `<button data-${action}="${action === 'mode' ? label : id}">${thumbnail(id, navImages[index][j])}<span>${localLabel(label)}<small>${t('Open in studio', 'Mở trong phòng sáng tạo')}</small></span>${badge(index === 3 && j < 3)}</button>`,
    );
    flyout.innerHTML =
      `<h3>${t(en, vi)}</h3>` +
      section(
        [
          null,
          t('Edit and extend', 'Chỉnh sửa và kéo dài'),
          t('Image tools', 'Công cụ hình ảnh'),
          t('Holidays and animation', 'Ngày lễ và hoạt hình'),
        ][index],
        rows,
      );
    if (index === 3)
      flyout.innerHTML += section(
        t('Scene ideas', 'Ý tưởng bối cảnh'),
        [8, 9, 10, 6, 3, 15].map(
          (id) => `<button data-scene="${id}">${picture(id)}${scenes[id][0]}</button>`,
        ),
      );
  }
  flyout.hidden = false;
  flyout.style.left = $('aside').getBoundingClientRect().right + 8 + 'px';
  flyout.style.top =
    Math.max(12, Math.min(button.getBoundingClientRect().top - 16, innerHeight - flyout.offsetHeight - 12)) +
    'px';
}
$('#navigation').addEventListener('pointerover', (e) => {
  const target = e.target.closest('[data-group]');
  if (target && e.pointerType === 'mouse' && !target.classList.contains('peek')) showFlyout(target);
});
$('#navigation').addEventListener('pointerout', (e) => {
  if (e.target.closest('[data-group]')) scheduleClose();
});
flyout.addEventListener('pointerenter', () => clearTimeout(hideTimer));
flyout.addEventListener('pointerleave', scheduleClose);
document.addEventListener('click', closeFlyout);
window.addEventListener('resize', closeFlyout);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeFlyout();
});
function positionMenu(key) {
  const anchor = $('[data-choose=' + key + ']');
  const rect = anchor.getBoundingClientRect();
  dialog.classList.add('popup');
  dialog.dataset.menu = key;
  anchor.setAttribute('aria-expanded', 'true');
  const { width, height } = dialog.getBoundingClientRect();
  const top = rect.bottom + height + 12 < innerHeight ? rect.bottom + 8 : Math.max(8, rect.top - height - 8);
  dialog.style.top = top + 'px';
  dialog.style.left = Math.max(8, Math.min(rect.left, innerWidth - width - 8)) + 'px';
}
dialog.addEventListener('close', () => {
  dialog.classList.remove('popup');
  dialog.style.removeProperty('top');
  dialog.style.removeProperty('left');
  delete dialog.dataset.menu;
  $$('[data-choose]').forEach((el) => el.removeAttribute('aria-expanded'));
});
window.addEventListener('resize', () => {
  if (dialog.open && dialog.dataset.menu) positionMenu(dialog.dataset.menu);
});
