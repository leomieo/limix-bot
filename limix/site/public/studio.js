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
let lang = read('language', 'en') === 'vi' ? 'vi' : 'en';
const t = (en, vi) => (lang === 'vi' ? vi : en);
const scenes = [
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
      ['Neon Dance', 'scene', 8],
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
    ...(festive ? [Math.floor(left / 86400) + 'd'] : []),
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
    create = nav('create', 'sparkles', 'Generate', 'Tạo prompt'),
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
                i === 0 ? `<strong class="symbol">${['▥', '∞', '𝕏', '▥'][j]}</strong>` : picture(id);
              return `<button data-${action}="${action === 'mode' ? label : id}">${thumb}${label}<em class="${hot ? 'hot' : ''}">${hot ? icon('flame') + ' HOT' : 'NEW'}</em></button>`;
            })
            .join('')}</div>`,
      )
      .join('');
}
function renderOptions() {
  for (const key of ['type', 'mode', 'model']) {
    $('[data-choose=' + key + ']').innerHTML =
      (key === 'model' ? '<img alt="" src="/favicon.svg">' : '') +
      '<span>' +
      settings[key] +
      '</span>' +
      icon('chevron-down');
  }
  $('[data-choose=options]').innerHTML =
    [isVideo() ? settings.duration : '', settings.quality, settings.ratio].filter(Boolean).join(' · ') +
    icon('sliders-horizontal');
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
  $('#trends').innerHTML = trends
    .map(([name, category, id], i) =>
      filter === 'All' || category === filter
        ? `<button class="card" data-preset="${i}">${picture(id).replace('</i>', `<small>${category.slice(0, -1)}</small></i>`)}${name}</button>`
        : '',
    )
    .join('');
  $('#trends').scrollLeft = 0;
}
function gallery() {
  $('#ideas').innerHTML = [1, 4, 5, 6, 7, 8, 9, 12]
    .map((id) => `<button data-scene="${id}">${picture(id)}${scenes[id][0]}</button>`)
    .join('');
  $('#recent').innerHTML = [1, 2, 5, 6, 3, 7, 8]
    .map(
      (id, i) =>
        `<button class="card" data-model="${id}">${picture([2, 5, 12, 11, 8, 9, 13][i])}${models[id]}</button>`,
    )
    .join('');
  $('#samples').innerHTML = [12, 15, 7, 2, 13, 4, 6, 11]
    .map(
      (id, i) =>
        `<button class="card" data-scene="${id}">${picture(id)}${['Cinematic Trailer', 'Product Showcase', 'Talking Avatar', 'Anime Scene', 'Nature B-roll', 'Neon City', 'Food Close-up', 'Fantasy Landscape'][i]}</button>`,
    )
    .join('');
  $('#mosaic').innerHTML = [14, 4, 15, 12, 10, 3, 7, 8, 0, 11, 13, 1, 5, 9, 2, 6]
    .map(
      (id) =>
        `<button data-scene="${id}">${picture(id)}<span>${scenes[id][0]}<br>${t('Use this prompt', 'Dùng prompt này')} ↗</span></button>`,
    )
    .join('');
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
        `<button ${i < 4 ? 'data-mode="' + name + '"' : 'data-scene="' + [9, 8, 15, 6, 12, 13][i - 4] + '"'}>${name} ›</button>`,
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
      ['Dùng prompt', 'Tạo prompt rồi sao chép sang công cụ AI của bạn. Đính kèm lại ảnh gốc nếu cần.'],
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
  $('#articles').innerHTML = articles
    .map(([name, text], i) => `<article>${picture([4, 10, 5][i])}<h4>${name}</h4><p>${text}</p></article>`)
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
        'You can draft prompts without signing in. Registration is for the Limix Bot desktop app.',
      ],
    ],
    [
      [
        'Nút Tạo prompt cho kết quả gì?',
        'Bạn nhận được văn bản kèm thông số để dán vào dịch vụ AI tạo video hoặc ảnh. Trang này không trừ tín dụng.',
      ],
      [
        'Bản nháp lưu ở đâu?',
        'Trình duyệt lưu tối đa 30 prompt. Bạn có thể xóa từng mục trong Lịch sử hoặc xóa dữ liệu trang để xóa tất cả.',
      ],
      [
        'Ảnh tham chiếu có được tải lên không?',
        'Ảnh chỉ hiển thị trong thẻ này. Hãy đính kèm lại ảnh khi dùng prompt ở dịch vụ tạo ảnh hoặc video.',
      ],
      [
        'Mô hình có hỗ trợ mọi thông số không?',
        'Đây là thông số dự kiến. Hãy kiểm tra giới hạn của nhà cung cấp khi sử dụng.',
      ],
      ['Tôi có cần đăng ký không?', 'Bạn có thể soạn prompt ngay. Tài khoản dùng cho ứng dụng Limix Bot.'],
    ],
  );
  $('#faq').innerHTML = questions
    .map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`)
    .join('');
}
function showcase(active) {
  $('#styles').innerHTML = ['Cinema', 'Anime', 'Nature', 'Product']
    .map((style, i) => `<button data-style="${i}" class="${active === i ? 'active' : ''}">${style}</button>`)
    .join('');
  const id = [12, 2, 13, 15][active];
  $('#showcase').innerHTML =
    picture(id) +
    `<div><h3>${scenes[id][0]}</h3><p>${scenes[id][1]}</p><button data-scene="${id}" class="gradient">${t('Use this prompt', 'Dùng prompt')} →</button></div>`;
}
function render() {
  document.documentElement.lang = lang;
  $$('[data-en]').forEach((el) => (el.textContent = el.dataset[lang]));
  promptBox.placeholder = t('Type your idea, then click Generate...', 'Nhập ý tưởng rồi chọn Tạo prompt...');
  clock();
  navigation();
  renderOptions();
  gallery();
  renderTrending();
  guide();
  showcase(0);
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
  drawer(false);
  dialog.close();
  $('#' + id).scrollIntoView({ block: 'start' });
}
function edit() {
  go('home');
  promptBox.focus({ preventScroll: true });
  if ($('#editor').getBoundingClientRect().bottom > innerHeight - 50)
    $('#editor').scrollIntoView({ block: 'center' });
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
              [k].map((item) => `<option ${item === settings[k] ? 'selected' : ''}>${item}</option>`)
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
            `<button data-pick="${key}" class="${settings[key] === item ? 'selected' : ''}">${item}</button>`,
        )
        .join(''),
    );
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
    t('Your prompt', 'Prompt của bạn'),
    `<div class="result"></div><p>${t('Copy this brief into your AI tool to render.', 'Sao chép prompt sang công cụ AI để tạo sản phẩm.')} ${reference ? t('Attach the image again there.', 'Đính kèm lại ảnh ở đó.') : ''}</p><small>${stored ? t('Saved in this browser.', 'Đã lưu trên trình duyệt này.') : t('Storage unavailable. Copy before closing.', 'Không thể lưu. Hãy sao chép trước khi đóng.')}</small><button class="gradient" data-action="copy">${icon('copy')} ${t('Copy prompt', 'Sao chép prompt')}</button><button data-action="export">${t('Download TXT', 'Tải tệp TXT')}</button>`,
  );
  $('.result').textContent = output;
}
function historyList() {
  const rows = saved();
  modal(
    t('History', 'Lịch sử'),
    rows.length
      ? rows
          .map(
            (_, i) =>
              `<div class="entry"><button data-restore="${i}"></button><button data-delete="${i}" aria-label="Delete">${icon('trash-2')}</button></div>`,
          )
          .join('')
      : `<p>${t('Your saved prompts will appear here on this device.', 'Prompt đã lưu trên thiết bị này sẽ xuất hiện tại đây.')}</p>`,
  );
  $$('[data-restore]').forEach((el, i) => (el.textContent = rows[i]));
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
  promptBox.value = text
    .join('\n\n')
    .replace(/^(Use the attached reference image\. |Dùng ảnh tham chiếu đính kèm\. )/, '');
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
const actions = {
  home: () => go('home'),
  create: edit,
  explore: () => go('gallery'),
  history: historyList,
  generate,
  account: () =>
    modal(
      t('Limix Bot account', 'Tài khoản Limix Bot'),
      `<a class="gradient" href="/dang-ky">${t('Sign up free', 'Đăng ký miễn phí')}</a><a href="https://tiktok.limixmedia.com/login">${t('Log in', 'Đăng nhập')}</a>`,
    ),
  language: () =>
    modal(
      'Language · Ngôn ngữ',
      `<button data-lang="en">English</button><button data-lang="vi">Tiếng Việt</button>`,
    ),
  dismiss: () => {
    $('.promo').hidden = true;
    write('dismissed', new Date().getFullYear());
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
      `<p>${t('Use Model Context Protocol tools in the Limix Bot desktop app. Review the permissions of each server before connecting it.', 'Dùng công cụ Model Context Protocol trong ứng dụng Limix Bot. Kiểm tra quyền của từng máy chủ trước khi kết nối.')}</p><button data-go="tai-ve" class="gradient">${t('Download Limix Bot', 'Tải Limix Bot')}</button><a href="https://github.com/leomieo/limix-bot">GitHub ↗</a>`,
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
  if (d.action) return actions[d.action]();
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
    setOption(d.pick, button.textContent);
    return dialog.close();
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
  if (e.target === dialog && !dialog.matches(':hover')) dialog.close();
});
$('.shade').onclick = () => drawer(false);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') drawer(false);
});
window.addEventListener('resize', () => {
  if (innerWidth >= 768) drawer(false);
});
$('#file').onchange = (e) => attach(e.target.files[0]);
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
