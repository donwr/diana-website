// Application constants for Diana Donatella video streaming
export const EVENTS = {
  VIDEO_CHANGED: 'diana:videoChanged',
  VIDEO_LOADING: 'diana:videoLoading', 
  VIDEO_LOADED: 'diana:videoLoaded',
  VIDEO_ERROR: 'diana:videoError',
  TRANSITION_START: 'diana:transitionStart',
  TRANSITION_END: 'diana:transitionEnd',
  PERFORMANCE_METRIC: 'diana:performanceMetric'
};

export const SELECTORS = {
  MAIN_VIDEO: '#bgVideo',
  TRACK_TITLE: '.track-info h2',
  SPOTIFY_LINK: '.track-info a',
  BUFFER_VIDEO: '#bufferVideo'
};

export const CSS_CLASSES = {
  LOADING: 'video-loading',
  ERROR: 'video-error',
  TRANSITIONING: 'video-transitioning',
  REDUCED_MOTION: 'reduced-motion'
};

export const ERROR_TYPES = {
  NETWORK_ERROR: 'NETWORK_ERROR',
  CLOUDFRONT_ERROR: 'CLOUDFRONT_ERROR',
  FORMAT_UNSUPPORTED: 'FORMAT_UNSUPPORTED',
  LOAD_TIMEOUT: 'LOAD_TIMEOUT',
  MANIFEST_ERROR: 'MANIFEST_ERROR'
};

export const VIDEO_STATES = {
  IDLE: 'idle',
  LOADING: 'loading', 
  READY: 'ready',
  PLAYING: 'playing',
  BUFFERING: 'buffering',
  ERROR: 'error',
  TRANSITIONING: 'transitioning'
};