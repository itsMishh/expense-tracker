/**
 * Contact form helper to intercept submission, submit to Formspree,
 * and display toast notification updates.
 */
export function initContactForm(showToast: () => void): void {
  const contactForm = document.getElementById('contact-form') as HTMLFormElement | null;
  if (!contactForm) return;

  contactForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const nameInput = document.getElementById('contact-name') as HTMLInputElement | null;
    const emailInput = document.getElementById('contact-email') as HTMLInputElement | null;
    const messageInput = document.getElementById('contact-message') as HTMLInputElement | null;

    const name = nameInput?.value.trim() ?? '';
    const email = emailInput?.value.trim() ?? '';
    const message = messageInput?.value.trim() ?? '';

    if (!name || !email || !message) return;

    // Toast elements
    const toastMsg = document.querySelector('.toast__message') as HTMLElement | null;
    const undoBtn = document.getElementById('btn-undo') as HTMLElement | null;
    const oldMsg = toastMsg ? toastMsg.textContent : '';

    const updateToast = (text: string) => {
      if (toastMsg) toastMsg.textContent = text;
      if (undoBtn) undoBtn.style.display = 'none';
      showToast();
    };

    const restoreToast = () => {
      setTimeout(() => {
        if (toastMsg) toastMsg.textContent = oldMsg;
        if (undoBtn) undoBtn.style.display = '';
      }, 5000);
    };

    updateToast('Sending message...');

    // Post to Formspree endpoint directly
    fetch('https://formspree.io/itsmisha101@gmail.com', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        name,
        email,
        message
      })
    })
      .then((response) => {
        if (response.ok) {
          updateToast('Message sent! Mishamath support will get back to you soon.');
          contactForm.reset();
        } else {
          updateToast('Failed to send. Please verify Formspree activation.');
        }
        restoreToast();
      })
      .catch(() => {
        updateToast('Connection error. Failed to send message.');
        restoreToast();
      });
  });
}

