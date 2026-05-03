// Environment configuration for Diana Donatella video streaming
export const CONFIG = {
  CLOUDFRONT: {
    // CloudFront distribution URL - to be configured when CDN is set up
    DISTRIBUTION_URL: 'https://dbubkrlyn01uz.cloudfront.net',
    SIGNED_URL_EXPIRY: 3600, // 1 hour
    RETRY_ATTEMPTS: 3,
    TIMEOUT: 10000 // 10 seconds
  },
  VIDEO: {
    FORMATS: ['webm-vp9', 'webm-vp8', 'mp4-h264'],
    MAX_BUFFER_SIZE: 2, // Number of videos to buffer
    TRANSITION_DURATION: 1000, // ms - matches existing CSS transition
    PRELOAD_THRESHOLD: 0.95, // Start preloading at 95% of current video
    LOOP_DELAY: 100 // Small delay before transitioning to next video
  },
  PERFORMANCE: {
    TARGET_LOAD_TIME: 2000, // ms
    METRICS_SAMPLE_RATE: 0.1, // 10% of users
    ERROR_THRESHOLD: 0.05, // 5% error rate threshold
    MAX_RETRY_DELAY: 5000 // Maximum delay between retries
  },
  ACCESSIBILITY: {
    ANNOUNCE_DELAY: 500, // Delay before announcing video changes
    REDUCED_MOTION_CLASS: 'reduced-motion'
  }
};

// Development vs Production detection
export const IS_DEVELOPMENT = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

// Local fallback paths for development
export const LOCAL_FALLBACKS = {
  'all-night': './assets/video/All-Night.mp4',
  'lost': './assets/video/Lost.mp4'
};