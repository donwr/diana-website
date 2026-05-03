/**
 * ContentUpdater - Manages dynamic content updates
 * Updates title, Spotify links, and other metadata on video changes
 */
import { EVENTS, SELECTORS, CSS_CLASSES } from '../config/constants.js';
import { CONFIG } from '../config/environment.js';

export class ContentUpdater {
  #titleElement = null;
  #linkElement = null;
  #currentTrack = null;
  #announceRegion = null;
  #isUpdating = false;

  constructor(titleSelector = SELECTORS.TRACK_TITLE, linkSelector = SELECTORS.SPOTIFY_LINK) {
    this.#titleElement = document.querySelector(titleSelector);
    this.#linkElement = document.querySelector(linkSelector);
    
    if (!this.#titleElement || !this.#linkElement) {
      console.warn('ContentUpdater: Title or link element not found');
    }
    
    this.#createAnnounceRegion();
    this.#setupEventListeners();
  }

  /**
   * Update content based on video change event
   * @param {Object} trackData - Video track data from manifest
   */
  async updateContent(trackData) {
    if (this.#isUpdating || !trackData) return;
    
    this.#isUpdating = true;
    
    try {
      // Update title with smooth transition
      await this.#updateTitle(trackData.title);
      
      // Update Spotify link
      await this.#updateSpotifyLink(trackData.spotifyUrl, trackData.title);
      
      // Store current track
      this.#currentTrack = trackData;
      
      // Announce to screen readers with delay
      setTimeout(() => {
        this.#announceToScreenReader(`Now playing: ${trackData.title} by ${trackData.artist}`);
      }, CONFIG.ACCESSIBILITY.ANNOUNCE_DELAY);
      
    } catch (error) {
      console.error('ContentUpdater error:', error);
    } finally {
      this.#isUpdating = false;
    }
  }

  /**
   * Get current track data
   */
  getCurrentTrack() {
    return this.#currentTrack;
  }

  /**
   * Update title with fade transition
   */
  async #updateTitle(newTitle) {
    if (!this.#titleElement || this.#titleElement.textContent.trim() === newTitle) {
      return;
    }

    // Check for reduced motion preference
    const reduceMotion = this.#shouldReduceMotion();
    
    if (reduceMotion) {
      // Instant update for reduced motion
      this.#titleElement.textContent = newTitle;
      return;
    }

    // Smooth transition
    return new Promise((resolve) => {
      // Fade out
      this.#titleElement.style.transition = 'opacity 0.5s ease-in-out';
      this.#titleElement.style.opacity = '0';
      
      setTimeout(() => {
        // Update text
        this.#titleElement.textContent = newTitle;
        
        // Fade in
        this.#titleElement.style.opacity = '1';
        
        setTimeout(() => {
          // Clean up transition
          this.#titleElement.style.transition = '';
          resolve();
        }, 500);
      }, 500);
    });
  }

  /**
   * Update Spotify link with proper attributes
   */
  async #updateSpotifyLink(spotifyUrl, trackTitle) {
    if (!this.#linkElement) return;

    // Update href
    this.#linkElement.href = spotifyUrl;
    
    // Update aria-label for accessibility
    this.#linkElement.setAttribute('aria-label', `Listen to ${trackTitle} on Spotify`);
    
    // Update title attribute
    this.#linkElement.title = `Listen to ${trackTitle} on Spotify`;
    
    // Ensure link opens in new tab
    this.#linkElement.target = '_blank';
    this.#linkElement.rel = 'noopener noreferrer';
  }

  /**
   * Create ARIA live region for screen reader announcements
   */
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

  /**
   * Announce content changes to screen readers
   */
  #announceToScreenReader(message) {
    if (!this.#announceRegion) return;
    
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

  /**
   * Setup event listeners for video changes
   */
  #setupEventListeners() {
    // Listen for video change events
    window.addEventListener(EVENTS.VIDEO_CHANGED, (event) => {
      const { video } = event.detail;
      if (video) {
        this.updateContent(video);
      }
    });

    // Listen for transition events to add loading states
    window.addEventListener(EVENTS.TRANSITION_START, () => {
      this.#addLoadingState();
    });

    window.addEventListener(EVENTS.TRANSITION_END, () => {
      this.#removeLoadingState();
    });

    // Listen for video errors
    window.addEventListener(EVENTS.VIDEO_ERROR, (event) => {
      this.#handleVideoError(event.detail);
    });

    // Listen for reduced motion changes
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    motionQuery.addEventListener('change', () => {
      this.#updateMotionPreference();
    });
  }

  /**
   * Add loading state visual indicators
   */
  #addLoadingState() {
    if (this.#titleElement) {
      this.#titleElement.classList.add(CSS_CLASSES.LOADING);
    }
    if (this.#linkElement) {
      this.#linkElement.classList.add(CSS_CLASSES.LOADING);
    }
  }

  /**
   * Remove loading state visual indicators
   */
  #removeLoadingState() {
    if (this.#titleElement) {
      this.#titleElement.classList.remove(CSS_CLASSES.LOADING);
    }
    if (this.#linkElement) {
      this.#linkElement.classList.remove(CSS_CLASSES.LOADING);
    }
  }

  /**
   * Handle video error states
   */
  #handleVideoError(errorDetail) {
    const { type, currentVideo } = errorDetail;
    
    // Update UI to reflect error state
    if (this.#titleElement) {
      this.#titleElement.classList.add(CSS_CLASSES.ERROR);
    }
    
    // Announce error to screen readers
    this.#announceToScreenReader(`Error loading video: ${currentVideo?.title || 'Unknown track'}`);
    
    // Log for debugging
    console.error('ContentUpdater handling video error:', { type, currentVideo });
  }

  /**
   * Check if user prefers reduced motion
   */
  #shouldReduceMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
           document.body.classList.contains(CONFIG.ACCESSIBILITY.REDUCED_MOTION_CLASS);
  }

  /**
   * Update motion preference and add class to body
   */
  #updateMotionPreference() {
    if (this.#shouldReduceMotion()) {
      document.body.classList.add(CONFIG.ACCESSIBILITY.REDUCED_MOTION_CLASS);
    } else {
      document.body.classList.remove(CONFIG.ACCESSIBILITY.REDUCED_MOTION_CLASS);
    }
  }

  /**
   * Force update content immediately (useful for initialization)
   */
  forceUpdate(trackData) {
    if (!trackData) return;
    
    this.#titleElement.textContent = trackData.title;
    this.#updateSpotifyLink(trackData.spotifyUrl, trackData.title);
    this.#currentTrack = trackData;
  }

  /**
   * Clean up resources
   */
  destroy() {
    // Remove event listeners
    window.removeEventListener(EVENTS.VIDEO_CHANGED, this.updateContent);
    window.removeEventListener(EVENTS.TRANSITION_START, this.#addLoadingState);
    window.removeEventListener(EVENTS.TRANSITION_END, this.#removeLoadingState);
    window.removeEventListener(EVENTS.VIDEO_ERROR, this.#handleVideoError);
    
    // Remove announce region
    if (this.#announceRegion && this.#announceRegion.parentNode) {
      this.#announceRegion.parentNode.removeChild(this.#announceRegion);
    }
    
    // Clear references
    this.#titleElement = null;
    this.#linkElement = null;
    this.#announceRegion = null;
    this.#currentTrack = null;
  }
}