/**
 * AccessibilityManager - Ensures WCAG 2.1 AA compliance
 * Manages ARIA announcements, keyboard navigation, and reduced motion preferences
 */
import { CONFIG } from '../config/environment.js';
import { EVENTS, CSS_CLASSES } from '../config/constants.js';

export class AccessibilityManager {
  #announceRegion = null;
  #skipLink = null;
  #lastAnnouncement = '';
  #reducedMotionEnabled = false;
  #keyboardNavigationEnabled = true;

  constructor(options = {}) {
    this.options = {
      announceDelay: CONFIG.ACCESSIBILITY.ANNOUNCE_DELAY,
      enableKeyboardNavigation: true,
      enableSkipLinks: true,
      enableAudioDescriptions: false, // Future enhancement
      ...options
    };
    
    this.#initialize();
  }

  /**
   * Announce video changes to screen readers
   * @param {string} message - Message to announce
   * @param {string} priority - 'polite' or 'assertive'
   */
  announceVideoChange(message, priority = 'polite') {
    if (!message || message === this.#lastAnnouncement) return;
    
    this.#lastAnnouncement = message;
    
    setTimeout(() => {
      this.#announceToScreenReader(message, priority);
    }, this.options.announceDelay);
  }

  /**
   * Announce loading states
   * @param {string} videoTitle - Title of video being loaded
   */
  announceLoading(videoTitle) {
    const message = `Loading ${videoTitle}...`;
    this.#announceToScreenReader(message, 'polite');
  }

  /**
   * Announce errors
   * @param {string} errorMessage - Error description
   */
  announceError(errorMessage) {
    const message = `Video error: ${errorMessage}`;
    this.#announceToScreenReader(message, 'assertive');
  }

  /**
   * Enable/disable reduced motion
   * @param {boolean} enabled - Whether to enable reduced motion
   */
  setReducedMotion(enabled) {
    this.#reducedMotionEnabled = enabled;
    
    if (enabled) {
      document.body.classList.add(CONFIG.ACCESSIBILITY.REDUCED_MOTION_CLASS);
    } else {
      document.body.classList.remove(CONFIG.ACCESSIBILITY.REDUCED_MOTION_CLASS);
    }
    
    // Notify components about motion preference change
    window.dispatchEvent(new CustomEvent('motionPreferenceChanged', {
      detail: { reducedMotion: enabled }
    }));
  }

  /**
   * Check if reduced motion is preferred
   * @returns {boolean} True if reduced motion is enabled
   */
  isReducedMotionEnabled() {
    return this.#reducedMotionEnabled;
  }

  /**
   * Set focus to main video element
   */
  focusMainVideo() {
    const video = document.querySelector('#bgVideo');
    if (video) {
      video.setAttribute('tabindex', '0');
      video.focus();
    }
  }

  /**
   * Update video element ARIA attributes
   * @param {Object} videoData - Current video information
   */
  updateVideoAria(videoData) {
    const video = document.querySelector('#bgVideo');
    if (!video || !videoData) return;
    
    video.setAttribute('aria-label', `Background video: ${videoData.title} by ${videoData.artist}`);
    video.setAttribute('title', `${videoData.title} - ${videoData.artist}`);
  }

  /**
   * Update link accessibility attributes
   * @param {Element} linkElement - Spotify link element
   * @param {Object} videoData - Current video information
   */
  updateLinkAria(linkElement, videoData) {
    if (!linkElement || !videoData) return;
    
    linkElement.setAttribute('aria-label', `Listen to ${videoData.title} on Spotify`);
    linkElement.setAttribute('title', `Listen to ${videoData.title} on Spotify`);
  }

  /**
   * Create and manage skip links
   */
  createSkipLinks() {
    if (!this.options.enableSkipLinks) return;
    
    this.#skipLink = document.createElement('a');
    this.#skipLink.href = '#main-content';
    this.#skipLink.textContent = 'Skip to main content';
    this.#skipLink.className = 'skip-link';
    this.#skipLink.style.cssText = `
      position: absolute;
      top: -40px;
      left: 6px;
      background: #000;
      color: #fff;
      padding: 8px;
      text-decoration: none;
      border-radius: 4px;
      z-index: 10000;
      transition: top 0.3s;
    `;
    
    // Show on focus
    this.#skipLink.addEventListener('focus', () => {
      this.#skipLink.style.top = '6px';
    });
    
    this.#skipLink.addEventListener('blur', () => {
      this.#skipLink.style.top = '-40px';
    });
    
    document.body.insertBefore(this.#skipLink, document.body.firstChild);
    
    // Add main content landmark
    const main = document.querySelector('.main');
    if (main) {
      main.id = 'main-content';
      main.setAttribute('role', 'main');
      main.setAttribute('aria-label', 'Diana Donatella music player');
    }
  }

  /**
   * Enhance social media links for accessibility
   */
  enhanceSocialLinks() {
    const socialLinks = document.querySelectorAll('.social a');
    
    socialLinks.forEach(link => {
      const icon = link.querySelector('i');
      if (!icon) return;
      
      const platform = this.#getSocialPlatform(icon.className);
      
      // Improve aria-label
      link.setAttribute('aria-label', `Visit Diana Donatella on ${platform}`);
      
      // Ensure proper attributes
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
      
      // Hide decorative icons from screen readers
      icon.setAttribute('aria-hidden', 'true');
    });
  }

  /**
   * Add keyboard navigation support
   */
  setupKeyboardNavigation() {
    if (!this.options.enableKeyboardNavigation) return;
    
    document.addEventListener('keydown', (event) => {
      this.#handleKeyboardEvent(event);
    });
    
    // Ensure video is focusable
    const video = document.querySelector('#bgVideo');
    if (video) {
      video.setAttribute('tabindex', '0');
      video.setAttribute('role', 'application');
      video.setAttribute('aria-label', 'Music video player - Press space to play/pause, right arrow for next video');
    }
  }

  /**
   * Handle keyboard events for navigation
   * @param {KeyboardEvent} event - Keyboard event
   */
  #handleKeyboardEvent(event) {
    // Don't interfere with form inputs
    if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') {
      return;
    }
    
    switch (event.code) {
      case 'Space':
      case 'Enter':
        event.preventDefault();
        this.#handlePlayPause();
        break;
        
      case 'ArrowRight':
        event.preventDefault();
        this.#handleNextVideo();
        break;
        
      case 'ArrowLeft':
        // Future: Previous video functionality
        break;
        
      case 'KeyM':
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          this.#handleMuteToggle();
        }
        break;
        
      case 'Escape':
        // Remove focus from video element
        if (document.activeElement?.id === 'bgVideo') {
          document.activeElement.blur();
        }
        break;
    }
  }

  #handlePlayPause() {
    const video = document.querySelector('#bgVideo');
    if (!video) return;
    
    if (video.paused) {
      video.play().then(() => {
        this.#announceToScreenReader('Video playing', 'polite');
      }).catch(() => {
        this.#announceToScreenReader('Unable to play video', 'assertive');
      });
    } else {
      video.pause();
      this.#announceToScreenReader('Video paused', 'polite');
    }
  }

  #handleNextVideo() {
    // Trigger next video event
    window.dispatchEvent(new CustomEvent('nextVideoRequested'));
    this.#announceToScreenReader('Loading next video', 'polite');
  }

  #handleMuteToggle() {
    const video = document.querySelector('#bgVideo');
    if (!video) return;
    
    video.muted = !video.muted;
    const status = video.muted ? 'muted' : 'unmuted';
    this.#announceToScreenReader(`Video ${status}`, 'polite');
  }

  // Private methods

  #initialize() {
    this.#createAnnounceRegion();
    this.#detectReducedMotion();
    this.#setupEventListeners();
    
    if (this.options.enableSkipLinks) {
      this.createSkipLinks();
    }
    
    if (this.options.enableKeyboardNavigation) {
      this.setupKeyboardNavigation();
    }
    
    // Enhance existing elements
    setTimeout(() => {
      this.enhanceSocialLinks();
      this.#enhanceTrackInfo();
    }, 100);
  }

  #createAnnounceRegion() {
    this.#announceRegion = document.createElement('div');
    this.#announceRegion.setAttribute('aria-live', 'polite');
    this.#announceRegion.setAttribute('aria-atomic', 'true');
    this.#announceRegion.setAttribute('role', 'status');
    this.#announceRegion.className = 'sr-only';
    this.#announceRegion.style.cssText = `
      position: absolute !important;
      left: -10000px !important;
      width: 1px !important;
      height: 1px !important;
      overflow: hidden !important;
      clip: rect(1px, 1px, 1px, 1px) !important;
      white-space: nowrap !important;
    `;
    
    document.body.appendChild(this.#announceRegion);
  }

  #announceToScreenReader(message, priority = 'polite') {
    if (!this.#announceRegion || !message) return;
    
    // Update aria-live attribute if priority changed
    this.#announceRegion.setAttribute('aria-live', priority);
    
    // Clear previous announcement
    this.#announceRegion.textContent = '';
    
    // Small delay to ensure screen readers notice the change
    setTimeout(() => {
      this.#announceRegion.textContent = message;
    }, 100);
    
    // Clear after announcement to avoid repetition
    setTimeout(() => {
      this.#announceRegion.textContent = '';
    }, 5000);
  }

  #detectReducedMotion() {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.setReducedMotion(motionQuery.matches);
    
    motionQuery.addEventListener('change', () => {
      this.setReducedMotion(motionQuery.matches);
    });
  }

  #setupEventListeners() {
    // Listen for video change events
    window.addEventListener(EVENTS.VIDEO_CHANGED, (event) => {
      const { video } = event.detail;
      if (video) {
        this.announceVideoChange(`Now playing: ${video.title} by ${video.artist}`);
        this.updateVideoAria(video);
      }
    });

    // Listen for video loading events
    window.addEventListener(EVENTS.VIDEO_LOADING, (event) => {
      const { video } = event.detail;
      if (video) {
        this.announceLoading(video.title);
      }
    });

    // Listen for video errors
    window.addEventListener(EVENTS.VIDEO_ERROR, (event) => {
      const { type, currentVideo } = event.detail;
      const videoTitle = currentVideo?.title || 'Unknown track';
      this.announceError(`Failed to load ${videoTitle}`);
    });

    // Listen for keyboard navigation requests
    window.addEventListener('nextVideoRequested', () => {
      // Forward to video queue if available
      if (window.dianaApp?.nextVideo) {
        window.dianaApp.nextVideo();
      }
    });
  }

  #enhanceTrackInfo() {
    // Add proper heading hierarchy
    const trackTitle = document.querySelector('.latest-release');
    if (trackTitle && trackTitle.tagName !== 'H2') {
      trackTitle.setAttribute('role', 'heading');
      trackTitle.setAttribute('aria-level', '2');
    }
    
    // Enhance track info container
    const trackInfo = document.querySelector('.track-info');
    if (trackInfo) {
      trackInfo.setAttribute('aria-label', 'Current track information');
      trackInfo.setAttribute('role', 'region');
    }
  }

  #getSocialPlatform(iconClasses) {
    const platformMap = {
      'fa-itunes-note': 'Apple Music',
      'fa-spotify': 'Spotify',
      'fa-tiktok': 'TikTok',
      'fa-deezer': 'Deezer',
      'fa-youtube': 'YouTube',
      'fa-instagram': 'Instagram',
      'fa-facebook': 'Facebook',
      'fa-envelope': 'Email'
    };
    
    for (const [iconClass, platform] of Object.entries(platformMap)) {
      if (iconClasses.includes(iconClass)) {
        return platform;
      }
    }
    
    return 'Social Media';
  }

  /**
   * Clean up resources
   */
  destroy() {
    if (this.#announceRegion?.parentNode) {
      this.#announceRegion.parentNode.removeChild(this.#announceRegion);
    }
    
    if (this.#skipLink?.parentNode) {
      this.#skipLink.parentNode.removeChild(this.#skipLink);
    }
    
    this.#announceRegion = null;
    this.#skipLink = null;
  }
}