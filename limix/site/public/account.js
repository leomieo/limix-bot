'use strict';
(() => {
  const direct = document.body.classList.contains('account-page');
  if (direct) {
    try {
      document.documentElement.lang =
        JSON.parse(localStorage.getItem('limix.studio.language')) === 'en' ? 'en' : 'vi';
    } catch {}
  }
  const tr = (en, vi) => (document.documentElement.lang === 'vi' ? vi : en);
  const modal = document.createElement('dialog');
  modal.id = 'studioAccount';
  modal.setAttribute('aria-labelledby', 'studioHeading');
  document.body.append(modal);
  const el = (s) => modal.querySelector(s);
  let account = {},
    email = '',
    busy = false,
    serial = 0;
  const googleMark = `<svg viewBox="0 0 24 24" aria-hidden="true" style="stroke:none"><circle cx="12" cy="12" r="12" fill="white"/><path fill="#4285f4" d="M20 12.2q0-.8-.14-1.5H12v3h4.5q-.33 1.54-1.8 2.5v2.05h2.7Q20 16 20 12.2"/><path fill="#34a853" d="M12 20q3.3 0 5.4-1.75l-2.7-2.05a4.9 4.9 0 0 1-7.3-2.67H4.65v2.1A8 8 0 0 0 12 20"/><path fill="#fbbc05" d="M7.4 13.53a5 5 0 0 1 0-3.06V8.36H4.65a8 8 0 0 0 0 7.27z"/><path fill="#ea4335" d="M12 7.1q1.9 0 3.18 1.22l2.38-2.33A8.1 8.1 0 0 0 4.65 8.36l2.75 2.11A4.83 4.83 0 0 1 12 7.1"/></svg>`;
  function message(code) {
    const copy = {
      busy: ['Please wait before trying again.', 'Bạn thử lại sau ít phút nhé.'],
      credentials: ['Check your login and password.', 'Tên đăng nhập hoặc mật khẩu chưa đúng.'],
      email: ['Check your email address.', 'Hãy kiểm tra địa chỉ email.'],
      username: [
        'Use 3–32 letters A–Z, digits, dots, hyphens or underscores.',
        'Tên đăng nhập gồm 3–32 ký tự A–Z, a–z, số, dấu chấm, gạch ngang hoặc gạch dưới.',
      ],
      password: ['Use at least 8 characters.', 'Mật khẩu cần ít nhất 8 ký tự.'],
      invalid: ['Please fill in all fields.', 'Vui lòng điền đầy đủ thông tin.'],
      taken: [
        'This name or email is taken. Try signing in.',
        'Tên đăng nhập hoặc email đã được sử dụng. Hãy thử đăng nhập.',
      ],
      delivery: ['Email could not be sent. Try again later.', 'Chưa gửi được email. Vui lòng thử lại sau.'],
      code: ['Incorrect verification code.', 'Mã xác thực chưa đúng.'],
      expired: [
        'This request has expired. Please start again.',
        'Yêu cầu đã hết hạn. Vui lòng thực hiện lại.',
      ],
      cancel: ['Google sign-in cancelled.', 'Đã hủy đăng nhập Google.'],
      identity: ['Could not verify this Google account.', 'Không xác minh được tài khoản Google này.'],
      untrusted: [
        'Sign up by email first, then link Google.',
        'Hãy đăng ký bằng email trước rồi liên kết Google.',
      ],
      existing: [
        'Sign in by email first, then link Google.',
        'Email này đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi chọn Liên kết Google.',
      ],
      conflict: [
        'Use the Google account with the same verified email.',
        'Hãy chọn tài khoản Google có cùng địa chỉ email đã xác thực.',
      ],
      resent: ['New code sent.', 'Đã gửi mã mới.'],
    };
    return tr(
      ...(copy[code] || [
        'Connection failed. Please try again.',
        'Chưa kết nối được máy chủ. Vui lòng thử lại.',
      ]),
    );
  }
  async function api(action, data) {
    const res = await fetch('/api/studio/' + action, {
      cache: 'no-store',
      credentials: 'same-origin',
      ...(data
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...data, lang: document.documentElement.lang }),
          }
        : {}),
    });
    const result = await res.json();
    if (!res.ok || result.error) throw new Error(result.error || 'failed');
    return result;
  }
  function updateSidebar() {
    const label = document.querySelector('#accountLabel');
    if (!label) return;
    label.textContent = account.username
      ? tr('My account', 'Tài khoản của tôi')
      : label.dataset[document.documentElement.lang];
    document.querySelector('.signup a:last-child').hidden = !!account.username;
  }
  async function refresh() {
    const id = ++serial;
    const result = await api('account');
    if (id !== serial) return;
    account = result;
    updateSidebar();
  }
  function page(view, notice = '') {
    let html = '',
      heading = '';
    const button = (act, text, cls = '') =>
      `<button type="button" data-step="${act}" class="${cls}">${text}</button>`;
    const google = button(
      'google',
      googleMark + tr('Sign in with Google', 'Đăng nhập bằng Google'),
      'primary',
    );
    const login = button('login', tr('Sign in', 'Đăng nhập'));
    const signup = button('register', tr('Sign up with email', 'Đăng ký bằng email'));
    if (view === 'intro') {
      heading = tr('Welcome to', 'Chào mừng đến với') + ' <strong>Limix Media</strong>';
      const rows = [
        [
          tr('Start with <strong>text or a photo</strong>', 'Bắt đầu từ <strong>văn bản hoặc ảnh</strong>'),
          tr('Describe a scene or add your own image.', 'Mô tả cảnh quay hoặc thêm ảnh của bạn.'),
        ],
        [
          tr('Explore <strong>AI video models</strong>', 'Khám phá <strong>mô hình video AI</strong>'),
          tr(
            'Browse examples for Kling, Seedance, Wan and more.',
            'Xem ví dụ cho Kling, Seedance, Wan và nhiều mô hình khác.',
          ),
        ],
        [
          tr('Plan <strong>camera and sound</strong>', 'Tùy chỉnh <strong>góc máy và âm thanh</strong>'),
          tr('Set the mood, duration and aspect ratio.', 'Chọn phong cách, thời lượng và tỷ lệ khung hình.'),
        ],
        [
          tr('Keep your <strong>prompt history</strong>', 'Xem lại <strong>lịch sử câu lệnh</strong>'),
          tr('Revisit up to 30 drafts in this browser.', 'Lưu tối đa 30 bản nháp trên trình duyệt này.'),
        ],
        [
          tr('<strong>No credit card</strong> required', '<strong>Không cần thẻ</strong> khi đăng ký'),
          tr(
            'Create your Limix Studio account with Google or email.',
            'Tạo tài khoản Limix Studio bằng Google hoặc email.',
          ),
        ],
      ];
      html = `<p class="subtitle">${tr('Sign in to your Limix Studio account.', 'Đăng nhập vào tài khoản Limix Studio.')}</p>
 <div class="gift"><svg aria-hidden="true"><use href="/assets/icons.svg#gift"/></svg>${tr('Free prompt library', 'Kho câu lệnh miễn phí')}</div>
 <ul>${rows.map(([name, note]) => `<li>${name}<small>${note}</small></li>`).join('')}</ul>
 ${google}<div class="alternatives">${signup}<span>·</span>${login}</div>${button('dismiss', tr('Not now', 'Để sau'), 'later')}`;
    } else if (view === 'account') {
      heading = tr('Your', 'Tài khoản') + ' <strong>Limix Studio</strong>';
      html = `<div class="profile"><img src="/assets/limix.svg" alt=""><b></b><p></p></div>
 ${account.linked ? `<p>${tr('Google connected', 'Đã liên kết Google')}</p>` : button('link', googleMark + tr('Link Google', 'Liên kết Google'), 'primary')}
 ${button('dismiss', tr('Continue', 'Tiếp tục'), 'primary') + button('logout', tr('Sign out', 'Đăng xuất'))}`;
    } else if (view === 'waiting') {
      heading = 'Limix Studio';
      html = `<p>${tr('Signing in…', 'Đang đăng nhập…')}</p>`;
    } else {
      const register = view === 'register',
        otp = view === 'verify';
      heading = otp
        ? tr('Verify your email', 'Xác thực email')
        : register
          ? tr('Create an account', 'Tạo tài khoản')
          : tr('Sign in', 'Đăng nhập');
      const input = (label, name, auto, type = 'text', attrs = '') =>
        `<label>${label}<input required autocomplete="${auto}" type="${type}" name="${name}" maxlength="${name === 'code' ? 6 : 256}" ${attrs}></label>`;
      html = `<p class="subtitle">${otp ? tr('Enter the six-digit code sent to ', 'Nhập mã gồm 6 chữ số đã gửi tới ') + '<b id="sent"></b>' : 'Limix Studio'}</p>
 <form novalidate data-form="${view}">
 ${
   otp
     ? input(tr('Verification code', 'Mã xác thực'), 'code', 'one-time-code', 'text', 'inputmode="numeric"')
     : (register
         ? input(tr('Username', 'Tên đăng nhập'), 'username', 'username') +
           input('Email', 'email', 'email', 'email')
         : input(tr('Email or username', 'Email hoặc tên đăng nhập'), 'login', 'username')) +
       input(
         register
           ? tr('Password (8 or more characters)', 'Mật khẩu (ít nhất 8 ký tự)')
           : tr('Password', 'Mật khẩu'),
         'password',
         register ? 'new-password' : 'current-password',
         'password',
       )
 }
 <button class="primary">${otp ? tr('Verify', 'Xác thực') : register ? tr('Sign up', 'Đăng ký') : tr('Sign in', 'Đăng nhập')}</button></form>
 ${otp ? button('resend', tr('Resend code', 'Gửi lại mã')) : google}
 <div class="alternatives">${register ? login : signup}${button('intro', tr('Back', 'Quay lại'))}</div>`;
    }
    el('.inner').innerHTML = `<h2 id="studioHeading">${heading}</h2>${html}<p role="status"></p>`;
    if (el('#sent')) el('#sent').textContent = email;
    if (view === 'account') {
      el('.profile b').textContent = account.username;
      el('.profile p').textContent = account.email;
    }
    if (notice) el('[role=status]').textContent = message(notice);
    el('.inner').scrollTop = 0;
    if (modal.open) (el('input') || el('h2')).focus({ preventScroll: true });
  }

  function open(view = 'intro') {
    if (modal.open) return;
    modal.innerHTML = `<div class="cinema">
 <video playsinline muted loop preload="none" poster="/media/effects/cinematic-neon.webp" src="/media/effects/cinematic-neon.mp4"></video>
 <div><small>LIMIX MEDIA</small>${tr('From a sentence<br>to a video.', 'Từ một câu chữ<br>đến một thước phim.')}</div></div>
 <div class="inner"></div><button class="exit" data-step="dismiss" aria-label="${tr('Close', 'Đóng')}">×</button>`;
    page(account.username && view !== 'waiting' ? 'account' : view);
    modal.showModal();
    if (typeof syncPlayback === 'function') syncPlayback();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && el('video').offsetWidth)
      el('video')
        .play()
        .catch(() => {});
  }
  async function submit(action, data = {}) {
    if (busy) return;
    busy = true;
    const status = el('[role=status]');
    status.textContent = tr('Please wait…', 'Đang xử lý…');
    modal.setAttribute('aria-busy', 'true');
    try {
      if (action === 'google' || action === 'link') {
        const result = await api('google', { link: action === 'link' });
        if (new URL(result.url).origin !== 'https://accounts.google.com') throw new Error('identity');
        try {
          localStorage.setItem('limix.studio.language', JSON.stringify(document.documentElement.lang));
        } catch {}
        const consent = new URL(result.url);
        consent.searchParams.set('hl', document.documentElement.lang);
        if (modal.open) location.assign(consent);
        return;
      }
      const result = await api(action, data);
      if (!result.ok) throw new Error('failed');
      if (!modal.open && ['resend','register'].includes(action)) return;
      if (action === 'resend') {
        status.textContent = message('resent');
        return;
      }
      if (action === 'register' && modal.open) {
        email = data.email.trim();
        return page('verify');
      }
      await refresh();
      if (!modal.open) return;
      if (action !== 'logout' && !account.username) throw new Error('expired');
      page(account.username ? 'account' : 'intro');
    } catch (e) {
      if (!modal.open) return;
      if (action === 'complete') {
        page(e.message === 'existing' ? 'login' : 'intro', e.message);
      } else if (action === 'verify' && e.message === 'expired') {
        page('register', 'expired');
      } else status.textContent = message(e.message);
      el('[role=status]').scrollIntoView({ block: 'nearest' });
    } finally {
      busy = false;
      modal.removeAttribute('aria-busy');
    }
  }
  modal.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    const data = Object.fromEntries(new FormData(form));
    if (form.dataset.form === 'verify') data.email = email;
    submit(form.dataset.form, data);
  });
  modal.addEventListener('click', (event) => {
    const step = event.target.closest('[data-step]')?.dataset.step;
    if (event.target === modal) {
      const r = modal.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        modal.close();
    }
    if (!step) return;
    if (step === 'dismiss') return modal.close();
    if (busy) return;
    if (['google', 'link', 'logout', 'resend'].includes(step)) submit(step, { email });
    else page(step);
  });
  modal.addEventListener('close', () => {
    el('video')?.pause();
    modal.replaceChildren();
    if (direct) location.replace('/');
    else if (typeof syncPlayback === 'function') syncPlayback();
  });
  document.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href^="/dang-ky"]');
    if (!anchor || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (typeof drawer === 'function') drawer(false);
    open(anchor.hash === '#login' ? 'login' : 'intro');
  });
  window.openStudioAccount = open;
  new MutationObserver(updateSidebar).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang'],
  });
  const match = location.hash.match(/^#studio=(lm\.[\w-]{43})$/);
  if (match) {
    history.replaceState(null, '', location.pathname);
    open('waiting');
    submit('complete', { state: match[1] });
  } else {
    if (direct) open(location.hash === '#login' ? 'login' : 'intro');
    refresh()
      .then(() => {
        if (account.username && modal.open && !busy) page('account');
      })
      .catch(() => {});
  }
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
})();
