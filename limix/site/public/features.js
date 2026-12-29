'use strict';
function featureSections() {
  const films = [
    [
      'Text to Video',
      'Text to Video',
      'Từ văn bản đến video',
      'Plan a shot around one movement. Specify your camera path, the subject and the light, then refine the timing in seconds.',
      'Bắt đầu bằng một chuyển động. Mô tả đường đi của máy quay, chủ thể, ánh sáng và thời lượng của cảnh.',
      15,
    ],
    [
      'Image to Video',
      'Image to Video',
      'Từ ảnh tĩnh đến video',
      'Preview a reference photo and describe what changes. Let the curtains move in a breeze while the camera stays still.',
      'Xem trước ảnh tham chiếu rồi mô tả điều cần thay đổi. Thử giữ máy quay cố định và để gió làm rèm cửa lay động.',
      9,
    ],
    [
      'Text to Image',
      'Image creation and editing',
      'Tạo và chỉnh sửa hình ảnh',
      'Set a visual direction with composition, texture and color. Switch to image editing to work from a reference.',
      'Chọn bố cục, chất liệu và màu sắc. Chuyển sang chế độ ảnh thành ảnh để làm việc từ ảnh mẫu.',
      13,
    ],
    [
      'Text to Video',
      'Dialogue and sound',
      'Lời thoại và âm thanh',
      'Write the exact line in quotation marks. Give the speaker a tone of voice and pair it with one sound from the scene.',
      'Đặt lời thoại trong dấu ngoặc kép. Mô tả giọng nói của nhân vật và chọn một âm thanh phù hợp với bối cảnh.',
      7,
    ],
  ];
  const sections = [
    [
      t('Studio features', 'Công cụ sáng tạo'),
      t('Build a better brief', 'Viết câu lệnh rõ ràng hơn'),
      [
        [
          'Shot length',
          'Thời lượng',
          'Choose 5, 10 or 15 seconds to give a scene room to breathe.',
          'Chọn 5, 10 hoặc 15 giây tùy theo diễn biến của cảnh.',
        ],
        [
          'Output quality',
          'Chất lượng hình ảnh',
          'Plan a quick 480p test or specify 1080p for a detailed final shot.',
          'Chọn 480p để thử nhanh hoặc 1080p khi muốn giữ nhiều chi tiết.',
        ],
        [
          'Frame size',
          'Tỉ lệ khung hình',
          'Try a vertical frame for a phone or a wide frame for a landscape.',
          'Dùng khung dọc cho điện thoại và khung ngang cho cảnh rộng.',
        ],
        [
          'Local history',
          'Lịch sử trên máy',
          'Reopen a saved draft to try a new direction without losing the first version.',
          'Mở lại bản nháp để thử hướng khác mà vẫn giữ phiên bản trước.',
        ],
        [
          'Model selection',
          'Chọn mô hình',
          'Include a target model so collaborators can see the intended workflow.',
          'Ghi rõ mô hình dự kiến để người cùng thực hiện biết bạn muốn dùng công cụ nào.',
        ],
        [
          'Reference image',
          'Ảnh tham chiếu',
          'Check the image beside your description before exporting the text.',
          'Đặt ảnh cạnh phần mô tả để đối chiếu trước khi xuất văn bản.',
        ],
      ],
    ],
    [
      '',
      `Limix Media · <span class="showcase-accent">${t('How creators plan their videos', 'Cách nhà sáng tạo lên ý tưởng video')}</span>`,
      [
        [
          'Marketing',
          'Tiếp thị',
          'Draft three openings for the same product and compare the hooks.',
          'Soạn ba cách mở đầu cho cùng một sản phẩm và so sánh sức hút.',
        ],
        [
          'Social video',
          'Mạng xã hội',
          'Frame a vertical shot around a gesture viewers can recognize at a glance.',
          'Đặt một cử chỉ dễ nhận biết vào giữa khung hình dọc.',
        ],
        [
          'Education',
          'Giáo dục',
          'Break a lesson into short, illustrated steps with consistent labels.',
          'Chia bài học thành các bước ngắn, mỗi bước có hình minh họa riêng.',
        ],
        [
          'Online stores',
          'Cửa hàng trực tuyến',
          'Plan close-ups of stitching, texture and the product in use.',
          'Mô tả cảnh cận đường may, chất liệu và cách sử dụng sản phẩm.',
        ],
        [
          'Film production',
          'Sản xuất phim',
          'Compare different lenses and lighting setups before going on location.',
          'Thử cách phối hợp ống kính với ánh sáng trước khi ra hiện trường.',
        ],
        [
          'Small teams',
          'Nhóm sáng tạo',
          'Pass a short shot list to an editor with format and timing included.',
          'Gửi danh sách cảnh kèm định dạng và thời lượng cho người dựng phim.',
        ],
      ],
    ],
    [
      '',
      t('Three prompts to try', 'Ba câu lệnh nên thử'),
      [12, 15, 13].map((i) => [
        englishScenes[i][0],
        vietnameseScenes[i][0],
        englishScenes[i][1],
        vietnameseScenes[i][1],
      ]),
    ],
    [
      t('Choosing a format', 'Chọn định dạng'),
      `${t('Choosing the frame', 'Chọn khung hình')} <span class="showcase-accent">${t('for your project', 'phù hợp với dự án')}</span>`,
      [
        [
          '16:9',
          '16:9',
          'Use a wide canvas for interviews and sweeping outdoor scenes.',
          'Dành cho phỏng vấn và toàn cảnh ngoài trời.',
        ],
        [
          '9:16',
          '9:16',
          'Keep the subject near the center of a full-screen mobile clip.',
          'Giữ chủ thể gần giữa khung khi quay dọc toàn màn hình điện thoại.',
        ],
        [
          '1:1',
          '1:1',
          'Frame a product for a square catalog or a social feed.',
          'Đặt sản phẩm vào khung vuông cho danh mục hoặc bảng tin.',
        ],
        [
          '4:3',
          '4:3',
          'Pair a classic frame with a family portrait or an archival scene.',
          'Tạo cảm giác cổ điển cho ảnh gia đình hoặc cảnh tư liệu.',
        ],
        [
          '3:4',
          '3:4',
          'Leave space around a portrait for the shoulders and hands.',
          'Chừa khoảng trống quanh vai và bàn tay khi chụp chân dung.',
        ],
        [
          '21:9',
          '21:9',
          'Use negative space to emphasize distance in a cinematic shot.',
          'Dùng khoảng trống để nhấn mạnh khoảng cách trong cảnh điện ảnh.',
        ],
      ],
    ],
    [
      t('Checklist', 'Danh sách kiểm tra'),
      `${t('What to check', 'Những điều cần kiểm tra')} <span class="showcase-accent">${t('before you generate', 'trước khi tạo video')}</span>`,
      [
        [
          'Check the subject',
          'Kiểm tra chủ thể',
          'Name who is in the shot and which details must stay consistent.',
          'Nêu rõ nhân vật và những chi tiết cần giữ nguyên qua từng cảnh.',
        ],
        [
          'Describe the movement',
          'Mô tả chuyển động',
          'Choose a single clear action for each short shot.',
          'Chọn một hành động rõ ràng cho mỗi cảnh ngắn.',
        ],
        [
          'Plan your audio',
          'Chuẩn bị âm thanh',
          'Separate dialogue from music and background sound.',
          'Phân biệt lời thoại, nhạc nền và âm thanh môi trường.',
        ],
        [
          'Check model support',
          'Kiểm tra mô hình',
          'Confirm the chosen resolution and length in the service you use.',
          'Kiểm tra độ phân giải và thời lượng mà dịch vụ bạn dùng hỗ trợ.',
        ],
        [
          'Save your draft',
          'Lưu bản nháp',
          'Download a text copy before switching to another device.',
          'Tải bản văn bản về trước khi chuyển sang thiết bị khác.',
        ],
        [
          'Render externally',
          'Tạo video bằng dịch vụ khác',
          'Limix Media prepares the prompt. Paste it into your chosen tool and attach your source image there.',
          'Limix Media giúp bạn soạn câu lệnh. Dán câu lệnh vào công cụ tạo video và đính kèm ảnh gốc tại đó.',
        ],
      ],
    ],
  ];
  const descriptions = [
    '',
    '',
    '',
    t(
      'Choose the frame around your subject and where people will watch. A wide shot shows the setting, while a vertical frame keeps attention on a face or a product.',
      'Chọn tỉ lệ theo chủ thể và nơi đăng video. Khung ngang giúp người xem thấy toàn cảnh, còn khung dọc tập trung vào gương mặt hoặc sản phẩm.',
    ),
    t(
      'Review the scene, motion and sound before moving your prompt into a video tool.',
      'Kiểm tra lại chủ thể, chuyển động và âm thanh trước khi đưa câu lệnh sang công cụ tạo video.',
    ),
  ];
  const cards = sections
    .map(
      ([tag, heading, items], i) =>
        `<section class="center feature row-${i}"><small>${tag}</small><h2>${heading}</h2>${descriptions[i] ? `<p class="section-copy">${descriptions[i]}</p>` : ''}<div class="grid">${items.map(([en, vi, a, b], j) => `<article>${i === 0 ? '<hr>' : i === 2 ? '<span class="quote">“</span>' : icon((i === 1 ? ['clapperboard', 'sparkles', 'image', 'camera', 'film', 'rocket'] : ['circle-help', 'video', 'audio-lines', 'check', 'bookmark', 'external-link'])[j])}<h4>${t(en, vi)}</h4><p>${t(a, b)}</p>${i === 2 ? `<button data-scene="${[12, 15, 13][j]}">${t('Use this prompt', 'Dùng câu lệnh')} →</button>` : ''}</article>`).join('')}</div></section>`,
    )
    .join('');
  swapClips(
    $('#features'),
    `<section class="center reel"><h2>Limix Media · <span class="showcase-accent">${t('Your AI prompt studio', 'Công cụ soạn lệnh cho ảnh và video AI')}</span></h2><p class="section-copy">${t('Plan the shot, work from a photo or write the dialogue for your scene.', 'Lên ý tưởng cảnh quay, dùng ảnh tham chiếu và viết lời thoại cho nhân vật.')}</p>${films.map(([mode, en, vi, a, b, id], i) => `<div class="split">${clip(id, 'landing/videos/' + extraClips[i + 1])}<div><h2 class="accent">${t(en, vi)}</h2><p>${t(a, b)}</p><button class="gradient" data-mode="${mode}">${localLabel(mode)} →</button></div></div>`).join('')}</section>` +
      cards,
  );
}
