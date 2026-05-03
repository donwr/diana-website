/**
 * VideoQueue - Manages dual buffer video streaming with CloudFront
 * Handles seamless transitions between videos with preloading
 */
import { CONFIG } from '../config/environment.js';
import { EVENTS, VIDEO_STATES, ERROR_TYPES } from '../config/constants.js';

export class VideoQueue {
  #activeVideo = null;
  #bufferVideo = null;
  #currentIndex = 0;
  #videoList = [];
  #isTransitioning = false;
  #cloudFrontClient = null;
  #state = VIDEO_STATES.IDLE;
  #eventTarget = new EventTarget();

  constructor(videoElement, cloudFrontClient, options = {}) {
    this.primaryVideo = videoElement;
    this.cloudFrontClient = cloudFrontClient;
    this.options = {
      preloadNext: true,
      transitionDuration: CONFIG.VIDEO.TRANSITION_DURATION,
      fallbackToLocal: true,
      autoTransition: true,
      ...options
    };
    
    this.#activeVideo = this.primaryVideo;
    this.#initializeBufferVideo();
    this.#setupEventListeners();
  }

  // Public API
  async loadVideoManifest(manifestUrl) {
    try {
      const response = await fetch(manifestUrl);
      if (!response.ok) {
        throw new Error(`Failed to load manifest: ${response.status}`);
      }
      
      const manifest = await response.json();
      this.#videoList = manifest.videos;
      
      if (this.#videoList.length > 0) {
        await this.#loadVideo(0);
        if (this.options.preloadNext && this.#videoList.length > 1) {
          this.#preloadNextVideo();
        }
      }
      
      this.#emit(EVENTS.VIDEO_LOADED, { 
        manifest, 
        currentVideo: this.getCurrentVideo() 
      });
      
      return manifest;
    } catch (error) {
      this.#handleError(ERROR_TYPES.MANIFEST_ERROR, error);
      throw error;
    }
  }

  async transitionToNext() {
    if (this.#isTransitioning || this.#videoList.length <= 1) {
      console.log('Transition blocked: transitioning =', this.#isTransitioning, 'videos =', this.#videoList.length);
      return false;
    }

    const nextIndex = (this.#currentIndex + 1) % this.#videoList.length;
    console.log(`Transitioning from ${this.#currentIndex} to ${nextIndex}`);
    console.trace('Transition called from:');
    return await this.#transitionToVideo(nextIndex);
  }

  async playCurrentVideo() {
    try {
      if (this.#activeVideo && this.#activeVideo.readyState >= 2) {
        await this.#activeVideo.play();
        this.#setState(VIDEO_STATES.PLAYING);
        return true;
      }
      return false;
    } catch (error) {
      this.#handleError(ERROR_TYPES.NETWORK_ERROR, error);
      return false;
    }
  }

  // Getters
  getCurrentVideo() {
    return this.#videoList[this.#currentIndex] || null;
  }

  getCurrentIndex() {
    return this.#currentIndex;
  }

  getQueueLength() {
    return this.#videoList.length;
  }

  getState() {
    return this.#state;
  }

  // Event handling
  addEventListener(type, listener) {
    this.#eventTarget.addEventListener(type, listener);
  }

  removeEventListener(type, listener) {
    this.#eventTarget.removeEventListener(type, listener);
  }

  // Private methods
  #initializeBufferVideo() {
    this.#bufferVideo = document.createElement('video');
    this.#bufferVideo.id = 'bufferVideo';
    this.#bufferVideo.muted = true;
    this.#bufferVideo.playsInline = true;
    this.#bufferVideo.style.cssText = `
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      z-index: -2;
      opacity: 0;
      pointer-events: none;
    `;
    
    // Insert buffer video after the main video
    this.primaryVideo.parentNode.insertBefore(this.#bufferVideo, this.primaryVideo.nextSibling);
  }

  #setupEventListeners() {
    // Event handler that works for any video element
    const handleEnded = (event) => {
      const video = event.target;
      const currentTime = video.currentTime;
      const duration = video.duration;
      const nearEnd = currentTime >= duration - 0.5; // Within 0.5s of end
      
      // Only handle if this is the currently active video
      if (video !== this.#activeVideo) {
        console.log('Ignoring ended event from non-active video');
        return;
      }
      
      console.log(`Video ended: ${this.getCurrentVideo()?.title} at ${currentTime.toFixed(2)}s/${duration.toFixed(2)}s (nearEnd: ${nearEnd})`);
      
      if (this.options.autoTransition && nearEnd) {
        // Small delay before transitioning to next video
        setTimeout(() => {
          console.log('Starting auto-transition to next video');
          this.transitionToNext();
        }, CONFIG.VIDEO.LOOP_DELAY);
      } else {
        console.log('Ignoring ended event - video did not reach natural end');
      }
    };

    // Attach event listeners to both video elements
    this.primaryVideo.addEventListener('ended', handleEnded);
    this.#bufferVideo.addEventListener('ended', handleEnded);

    // Event handlers that work for any video element
    const handleTimeUpdate = (event) => {
      // Only handle if this is the currently active video
      if (event.target === this.#activeVideo) {
        this.#handleVideoProgress();
      }
    };

    const handleLoadedData = (event) => {
      if (event.target === this.#activeVideo) {
        console.log(`Video loaded: ${this.getCurrentVideo()?.title}, duration: ${event.target.duration}s`);
      }
    };

    const handlePlay = (event) => {
      if (event.target === this.#activeVideo) {
        console.log(`Video started playing: ${this.getCurrentVideo()?.title}`);
      }
    };

    const handlePause = (event) => {
      const video = event.target;
      if (video === this.#activeVideo) {
        console.log(`Video paused: ${this.getCurrentVideo()?.title}`);
        // Don't let external pauses trigger ended events during normal playback
        if (!this.#isTransitioning && video.currentTime < video.duration - 0.1) {
          console.log('Resuming paused video to prevent premature ending');
          setTimeout(() => {
            if (video.paused && video === this.#activeVideo) {
              video.play().catch(e => console.warn('Resume failed:', e));
            }
          }, 100);
        }
      }
    };

    const handleError = (event) => {
      if (event.target === this.#activeVideo) {
        this.#handleError(ERROR_TYPES.NETWORK_ERROR, event.target.error);
      }
    };

    const handleLoadStart = (event) => {
      if (event.target === this.#activeVideo) {
        this.#setState(VIDEO_STATES.LOADING);
      }
    };

    const handleCanPlayThrough = (event) => {
      if (event.target === this.#activeVideo) {
        this.#setState(VIDEO_STATES.READY);
      }
    };

    // Attach event listeners to both video elements
    this.primaryVideo.addEventListener('timeupdate', handleTimeUpdate);
    this.#bufferVideo.addEventListener('timeupdate', handleTimeUpdate);
    
    this.primaryVideo.addEventListener('loadeddata', handleLoadedData);
    this.#bufferVideo.addEventListener('loadeddata', handleLoadedData);
    
    this.primaryVideo.addEventListener('play', handlePlay);
    this.#bufferVideo.addEventListener('play', handlePlay);
    
    this.primaryVideo.addEventListener('pause', handlePause);
    this.#bufferVideo.addEventListener('pause', handlePause);
    
    this.primaryVideo.addEventListener('error', handleError);
    this.#bufferVideo.addEventListener('error', handleError);
    
    this.primaryVideo.addEventListener('loadstart', handleLoadStart);
    this.#bufferVideo.addEventListener('loadstart', handleLoadStart);
    
    this.primaryVideo.addEventListener('canplaythrough', handleCanPlayThrough);
    this.#bufferVideo.addEventListener('canplaythrough', handleCanPlayThrough);

    // Buffer video events
    this.#bufferVideo.addEventListener('error', (event) => {
      console.warn('Buffer video error:', event.target.error);
      // Buffer errors are non-critical, just log them
    });
  }

  async #loadVideo(index) {
    const video = this.#videoList[index];
    if (!video) return false;

    console.log(`Loading video ${index}: ${video.title} (${video.duration}s)`);
    this.#setState(VIDEO_STATES.LOADING);
    this.#emit(EVENTS.VIDEO_LOADING, { video, index });

    try {
      const videoUrl = await this.#getOptimalVideoUrl(video);
      console.log(`Video URL for ${video.title}: ${videoUrl}`);
      
      // Load into active video
      this.#activeVideo.src = videoUrl;
      this.#activeVideo.load();
      
      this.#currentIndex = index;
      
      // Emit video changed event
      this.#emit(EVENTS.VIDEO_CHANGED, { 
        video, 
        index, 
        url: videoUrl 
      });
      
      return true;
    } catch (error) {
      this.#handleError(ERROR_TYPES.LOAD_TIMEOUT, error);
      return false;
    }
  }

  async #transitionToVideo(index) {
    if (this.#isTransitioning) return false;

    this.#isTransitioning = true;
    this.#setState(VIDEO_STATES.TRANSITIONING);
    this.#emit(EVENTS.TRANSITION_START, { 
      fromIndex: this.#currentIndex, 
      toIndex: index 
    });

    try {
      const video = this.#videoList[index];
      const videoUrl = await this.#getOptimalVideoUrl(video);
      
      // Load next video into buffer
      this.#bufferVideo.src = videoUrl;
      this.#bufferVideo.load();
      
      // Wait for buffer video to be ready
      await this.#waitForVideoReady(this.#bufferVideo);
      
      // Start buffer video
      await this.#bufferVideo.play();
      
      // Smooth transition using CSS
      this.#performVisualTransition();
      
      // Wait for transition to complete
      await this.#delay(this.options.transitionDuration);
      
      // Swap videos
      this.#swapVideos();
      
      this.#currentIndex = index;
      this.#isTransitioning = false;
      this.#setState(VIDEO_STATES.PLAYING);
      
      this.#emit(EVENTS.TRANSITION_END, { 
        video, 
        index, 
        url: videoUrl 
      });
      
      this.#emit(EVENTS.VIDEO_CHANGED, { 
        video, 
        index, 
        url: videoUrl 
      });
      
      // Preload next video if enabled
      if (this.options.preloadNext) {
        this.#preloadNextVideo();
      }
      
      return true;
    } catch (error) {
      this.#isTransitioning = false;
      this.#handleError(ERROR_TYPES.NETWORK_ERROR, error);
      return false;
    }
  }

  #performVisualTransition() {
    // Bring buffer video to front with fade in
    this.#bufferVideo.style.zIndex = '-1';
    this.#bufferVideo.style.opacity = '1';
    this.#bufferVideo.style.transition = `opacity ${this.options.transitionDuration}ms ease-in-out`;
    
    // Fade out active video
    this.#activeVideo.style.opacity = '0';
    this.#activeVideo.style.transition = `opacity ${this.options.transitionDuration}ms ease-in-out`;
  }

  #swapVideos() {
    console.log(`Swapping videos: old=${this.#activeVideo.src.split('/').pop()} -> new=${this.#bufferVideo.src.split('/').pop()}`);
    
    // Pause old video
    this.#activeVideo.pause();
    
    // Swap references first to avoid visual glitches
    const temp = this.#activeVideo;
    this.#activeVideo = this.#bufferVideo;
    this.#bufferVideo = temp;
    
    // Reset styles after swapping
    this.#activeVideo.style.opacity = '1';
    this.#activeVideo.style.transition = '';
    this.#activeVideo.style.zIndex = '-1';
    
    this.#bufferVideo.style.opacity = '0';
    this.#bufferVideo.style.transition = '';
    this.#bufferVideo.style.zIndex = '-2';
    
    // Update primary video reference for external access
    this.primaryVideo = this.#activeVideo;
    
    // IMPORTANT: Event listeners stay with the original DOM element
    // No need to re-attach since we're swapping references, not DOM elements
    
    console.log(`Active video after swap: ${this.#activeVideo.src.split('/').pop()}`);
  }

  async #preloadNextVideo() {
    // Don't preload if we're transitioning or if there's only one video
    if (this.#isTransitioning || this.#videoList.length <= 1) {
      return;
    }
    
    const nextIndex = (this.#currentIndex + 1) % this.#videoList.length;
    const nextVideo = this.#videoList[nextIndex];
    
    if (nextVideo) {
      try {
        const videoUrl = await this.#getOptimalVideoUrl(nextVideo);
        // Only preload if buffer video is different from what we want
        if (this.#bufferVideo.src !== videoUrl) {
          this.#bufferVideo.src = videoUrl;
          this.#bufferVideo.load();
          console.log(`Preloaded next video: ${nextVideo.title}`);
        }
      } catch (error) {
        console.warn('Preload failed:', error);
        // Preload failures are non-critical
      }
    }
  }

  #handleVideoProgress() {
    if (this.#activeVideo && this.options.preloadNext) {
      const progress = this.#activeVideo.currentTime / this.#activeVideo.duration;
      
      if (progress >= CONFIG.VIDEO.PRELOAD_THRESHOLD && !this.#isTransitioning) {
        this.#preloadNextVideo();
      }
      
      // Debug: Log progress for Lost video specifically and check for stuck videos
      const currentVideo = this.getCurrentVideo();
      if (currentVideo?.title === 'Lost' && this.#activeVideo.currentTime > 15) {
        console.log(`Lost video progress: ${this.#activeVideo.currentTime.toFixed(1)}s / ${this.#activeVideo.duration.toFixed(1)}s`);
        
        // Safety: If video is very close to end but hasn't triggered ended event
        if (this.#activeVideo.currentTime >= this.#activeVideo.duration - 0.1 && !this.#isTransitioning) {
          console.log('Video stuck near end, forcing transition');
          setTimeout(() => {
            if (!this.#isTransitioning) {
              this.transitionToNext();
            }
          }, 500);
        }
      }
    }
  }

  async #getOptimalVideoUrl(video) {
    if (this.cloudFrontClient) {
      try {
        return await this.cloudFrontClient.getVideoUrl(video.id);
      } catch (error) {
        console.warn('CloudFront failed, falling back to local:', error);
      }
    }
    
    // Fallback to local video
    return video.local;
  }

  async #waitForVideoReady(videoElement, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error('Video load timeout'));
      }, timeout);

      const handleCanPlay = () => {
        clearTimeout(timeoutId);
        videoElement.removeEventListener('canplaythrough', handleCanPlay);
        videoElement.removeEventListener('error', handleError);
        resolve();
      };

      const handleError = (event) => {
        clearTimeout(timeoutId);
        videoElement.removeEventListener('canplaythrough', handleCanPlay);
        videoElement.removeEventListener('error', handleError);
        reject(event.target.error);
      };

      if (videoElement.readyState >= 3) {
        clearTimeout(timeoutId);
        resolve();
      } else {
        videoElement.addEventListener('canplaythrough', handleCanPlay);
        videoElement.addEventListener('error', handleError);
      }
    });
  }

  #delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  #setState(state) {
    this.#state = state;
  }

  #emit(eventType, data) {
    this.#eventTarget.dispatchEvent(new CustomEvent(eventType, { detail: data }));
    
    // Also emit on window for global listeners
    window.dispatchEvent(new CustomEvent(eventType, { detail: data }));
  }

  #handleError(type, error) {
    console.error(`VideoQueue ${type}:`, error);
    this.#setState(VIDEO_STATES.ERROR);
    this.#emit(EVENTS.VIDEO_ERROR, { type, error, currentVideo: this.getCurrentVideo() });
  }

  // Cleanup
  destroy() {
    this.#activeVideo?.pause();
    this.#bufferVideo?.pause();
    
    if (this.#bufferVideo?.parentNode) {
      this.#bufferVideo.parentNode.removeChild(this.#bufferVideo);
    }
    
    this.#eventTarget = null;
    this.#videoList = [];
  }
}