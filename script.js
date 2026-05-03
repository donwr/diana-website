// Diana Donatella Video Streaming System
import { VideoQueue } from './modules/videoQueue.js';
import { ContentUpdater } from './modules/contentUpdater.js';
import { CloudFrontClient } from './modules/cloudFrontClient.js';
import { PerformanceMonitor } from './modules/performanceMonitor.js';
import { AccessibilityManager } from './modules/accessibilityManager.js';
import { CONFIG } from './config/environment.js';
import { EVENTS, SELECTORS } from './config/constants.js';

class DianaVideoApp {
  constructor() {
    this.videoQueue = null;
    this.contentUpdater = null;
    this.cloudFrontClient = null;
    this.performanceMonitor = null;
    this.accessibilityManager = null;
    this.isInitialized = false;
    
    this.init();
  }

  async init() {
    try {
      // Get main video element
      const videoElement = document.querySelector(SELECTORS.MAIN_VIDEO);
      if (!videoElement) {
        throw new Error('Main video element not found');
      }

      // Initialize performance monitoring
      this.performanceMonitor = new PerformanceMonitor();
      
      // Initialize accessibility features
      this.accessibilityManager = new AccessibilityManager();
      
      // Initialize CloudFront client
      this.cloudFrontClient = new CloudFrontClient();
      
      // Initialize content updater
      this.contentUpdater = new ContentUpdater();
      
      // Initialize video queue with dual buffering
      this.videoQueue = new VideoQueue(videoElement, this.cloudFrontClient, {
        autoTransition: true,
        preloadNext: true,
        fallbackToLocal: true
      });

      // Load video manifest and start streaming
      await this.loadVideoManifest();
      
      // Setup event listeners
      this.setupEventListeners();
      
      // Start first video
      await this.startVideoPlayback();
      
      this.isInitialized = true;
      console.log('Diana Video App initialized successfully');
      
    } catch (error) {
      console.error('Failed to initialize Diana Video App:', error);
      this.fallbackToStaticVideo();
    }
  }

  async loadVideoManifest() {
    try {
      await this.videoQueue.loadVideoManifest('./assets/data/videoManifest.json');
    } catch (error) {
      console.error('Failed to load video manifest:', error);
      throw error;
    }
  }

  async startVideoPlayback() {
    try {
      // Initialize content with first video
      const currentVideo = this.videoQueue.getCurrentVideo();
      if (currentVideo) {
        this.contentUpdater.forceUpdate(currentVideo);
      }
      
      // Start video playback
      await this.videoQueue.playCurrentVideo();
      
    } catch (error) {
      console.error('Failed to start video playback:', error);
      throw error;
    }
  }

  setupEventListeners() {
    // Preserve existing mobile touch handler functionality
    document.addEventListener('touchstart', () => {
      if (this.isInitialized && this.videoQueue) {
        this.videoQueue.playCurrentVideo();
      } else {
        // Fallback to original behavior
        const video = document.getElementById('bgVideo');
        if (video) video.play();
      }
    }, false);

    // Handle video transitions
    window.addEventListener(EVENTS.VIDEO_CHANGED, (event) => {
      const timestamp = new Date().toISOString().substr(11, 12);
      console.log(`[${timestamp}] Video changed:`, event.detail.video.title, 'Index:', event.detail.index);
    });

    // Handle video errors
    window.addEventListener(EVENTS.VIDEO_ERROR, (event) => {
      console.error('Video error:', event.detail);
      // Could implement retry logic or user notification here
    });

    // Handle performance metrics
    window.addEventListener(EVENTS.PERFORMANCE_METRIC, (event) => {
      console.log('Performance metric:', event.detail);
    });

    // Handle visibility changes (pause/resume when tab becomes visible/hidden)
    document.addEventListener('visibilitychange', () => {
      if (!this.isInitialized) return;
      
      if (document.hidden) {
        // Tab is hidden, could pause video to save bandwidth
        console.log('Tab hidden - video continues playing');
      } else {
        // Tab is visible, ensure video is playing
        this.videoQueue.playCurrentVideo();
      }
    });

    // Handle keyboard controls for accessibility
    document.addEventListener('keydown', (event) => {
      if (!this.isInitialized) return;
      
      // Space or Enter to play/pause
      if (event.code === 'Space' || event.code === 'Enter') {
        event.preventDefault();
        this.togglePlayback();
      }
      
      // Arrow keys for navigation
      if (event.code === 'ArrowRight') {
        event.preventDefault();
        this.videoQueue.transitionToNext();
      }
    });

    // Handle reduced motion preference changes
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    motionQuery.addEventListener('change', () => {
      if (motionQuery.matches) {
        document.body.classList.add('reduced-motion');
      } else {
        document.body.classList.remove('reduced-motion');
      }
    });
  }

  async togglePlayback() {
    const video = document.querySelector(SELECTORS.MAIN_VIDEO);
    if (!video) return;
    
    try {
      if (video.paused) {
        await this.videoQueue.playCurrentVideo();
      } else {
        video.pause();
      }
    } catch (error) {
      console.error('Playback toggle failed:', error);
    }
  }

  fallbackToStaticVideo() {
    console.log('Falling back to static video mode');
    
    // Preserve original touch functionality
    document.addEventListener('touchstart', function() {
      var video = document.getElementById('bgVideo');
      if (video) video.play();
    }, false);
    
    // Set up basic error handling
    const video = document.getElementById('bgVideo');
    if (video) {
      video.addEventListener('error', (event) => {
        console.error('Video playback error:', event.target.error);
      });
    }
  }

  // Public API for manual control
  async nextVideo() {
    if (this.isInitialized && this.videoQueue) {
      return await this.videoQueue.transitionToNext();
    }
    return false;
  }

  getCurrentTrack() {
    if (this.isInitialized && this.contentUpdater) {
      return this.contentUpdater.getCurrentTrack();
    }
    return null;
  }

  getVideoStats() {
    if (this.isInitialized) {
      return {
        currentIndex: this.videoQueue.getCurrentIndex(),
        queueLength: this.videoQueue.getQueueLength(),
        state: this.videoQueue.getState(),
        cloudFrontStats: this.cloudFrontClient.getCacheStats(),
        performance: this.performanceMonitor.getPerformanceSummary()
      };
    }
    return null;
  }

  getDetailedMetrics() {
    if (this.isInitialized && this.performanceMonitor) {
      return this.performanceMonitor.getDetailedMetrics();
    }
    return null;
  }

  // Cleanup
  destroy() {
    if (this.videoQueue) {
      this.videoQueue.destroy();
    }
    if (this.contentUpdater) {
      this.contentUpdater.destroy();
    }
    if (this.cloudFrontClient) {
      this.cloudFrontClient.destroy();
    }
    if (this.performanceMonitor) {
      this.performanceMonitor.destroy();
    }
    if (this.accessibilityManager) {
      this.accessibilityManager.destroy();
    }
  }
}

// Initialize the application when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.dianaApp = new DianaVideoApp();
  });
} else {
  window.dianaApp = new DianaVideoApp();
}

// Expose app instance globally for debugging/manual control
window.dianaApp = window.dianaApp || null;
