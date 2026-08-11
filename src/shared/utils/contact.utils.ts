/**
 * Contact form helper: intercepts submission, posts to Formspree, and reports progress
 * through the centralized toast (see toast.utils.ts). No DOM poking — each state is just
 * another showToast() call.
 */
import { showToast } from './toast.utils.js';

export function initContactForm(): void {
  const contactForm = document.getElementById('contact-form') as HTMLFormElement | null;
  if (!contactForm) return;

  contactForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const name = (document.getElementById('contact-name') as HTMLInputElement | null)?.value.trim() ?? '';
    const email = (document.getElementById('contact-email') as HTMLInputElement | null)?.value.trim() ?? '';
    const message = (document.getElementById('contact-message') as HTMLInputElement | null)?.value.trim() ?? '';

    if (!name || !email || !message) return;

    showToast('Sending message…');

    fetch('https://formspree.io/itsmisha101@gmail.com', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ name, email, message })
    })
      .then((response) => {
        if (response.ok) {
          showToast('Message sent! Mishamath support will get back to you soon.', { variant: 'success' });
          contactForm.reset();
        } else {
          showToast('Failed to send. Please verify Formspree activation.', { variant: 'error' });
        }
      })
      .catch(() => showToast('Connection error. Failed to send message.', { variant: 'error' }));
  });
}
