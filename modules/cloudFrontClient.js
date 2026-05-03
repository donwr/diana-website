/**
 * CloudFrontClient - Handles CloudFront CDN integration
 * Manages video URL generation, caching, and fallback mechanisms
 */
import { CONFIG, IS_DEVELOPMENT, LOCAL_FALLBACKS } from '../config/environment.js';
import { ERROR_TYPES } from '../config/constants.js';

export class CloudFrontClient {
  #baseUrl = '';
  #signedUrlCache = new Map();
  #performanceMonitor = null;
  #isAvailable = false;

  constructor(distributionUrl = CONFIG.CLOUDFRONT.DISTRIBUTION_URL, options = {}) {
    this.#baseUrl = distributionUrl;
    this.options = {
      cacheMaxAge: CONFIG.CLOUDFRONT.SIGNED_URL_EXPIRY * 1000, // Convert to ms
      retryAttempts: CONFIG.CLOUDFRONT.RETRY_ATTEMPTS,
      timeout: CONFIG.CLOUDFRONT.TIMEOUT,
      fallbackToLocal: true,
      ...options
    };
    
    this.#initializeClient();
  }

  /**
   * Get optimal video URL for given video ID
   * @param {string} videoId - Video identifier from manifest
   * @param {string} preferredFormat - Preferred video format
   * @returns {Promise<string>} - Video URL (CloudFront or local fallback)
   */
  async getVideoUrl(videoId, preferredFormat = null) {
    // In development, use local files first
    if (IS_DEVELOPMENT && LOCAL_FALLBACKS[videoId]) {
      console.log(`Development mode: Using local fallback for ${videoId}`);
      return LOCAL_FALLBACKS[videoId];
    }

    // Check if CloudFront is available
    if (!this.#isAvailable) {
      return this.#getFallbackUrl(videoId);
    }

    try {
      // Determine optimal format
      const format = preferredFormat || this.#getOptimalFormat();
      const cacheKey = `${videoId}-${format}`;
      
      // Check cache first
      if (this.#signedUrlCache.has(cacheKey)) {
        const cachedEntry = this.#signedUrlCache.get(cacheKey);
        if (this.#isCacheValid(cachedEntry)) {
          return cachedEntry.url;
        } else {
          this.#signedUrlCache.delete(cacheKey);
        }
      }

      // Generate new signed URL
      const signedUrl = await this.#generateSignedUrl(videoId, format);
      
      // Cache the URL
      this.#signedUrlCache.set(cacheKey, {
        url: signedUrl,
        timestamp: Date.now(),
        format
      });
      
      return signedUrl;
      
    } catch (error) {
      console.warn(`CloudFront failed for ${videoId}, using fallback:`, error);
      return this.#getFallbackUrl(videoId);
    }
  }

  /**
   * Check CloudFront availability
   * @returns {Promise<boolean>} - True if CloudFront is available
   */
  async checkAvailability() {
    try {
      // Simple HEAD request to test CloudFront connectivity
      const testUrl = `${this.#baseUrl}/health-check`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      
      const response = await fetch(testUrl, {
        method: 'HEAD',
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      this.#isAvailable = response.ok;
      return this.#isAvailable;
      
    } catch (error) {
      console.warn('CloudFront availability check failed:', error);
      this.#isAvailable = false;
      return false;
    }
  }

  /**
   * Preload video URLs for given video IDs
   * @param {Array<string>} videoIds - Array of video IDs to preload
   */
  async preloadUrls(videoIds) {
    const preloadPromises = videoIds.map(async (videoId) => {
      try {
        await this.getVideoUrl(videoId);
      } catch (error) {
        console.warn(`Preload failed for ${videoId}:`, error);
      }
    });
    
    await Promise.allSettled(preloadPromises);
  }

  /**
   * Clear cached URLs (useful for development/testing)
   */
  clearCache() {
    this.#signedUrlCache.clear();
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    const now = Date.now();
    const validEntries = Array.from(this.#signedUrlCache.values())
      .filter(entry => this.#isCacheValid(entry));
    
    return {
      totalEntries: this.#signedUrlCache.size,
      validEntries: validEntries.length,
      isAvailable: this.#isAvailable,
      baseUrl: this.#baseUrl
    };
  }

  // Private methods

  /**
   * Initialize CloudFront client
   */
  async #initializeClient() {
    // Check if we have a valid CloudFront URL
    if (!this.#baseUrl || this.#baseUrl.includes('placeholder')) {
      console.warn('CloudFront not configured, will use local fallbacks');
      this.#isAvailable = false;
      return;
    }

    // Test connectivity
    await this.checkAvailability();
  }

  /**
   * Generate signed CloudFront URL
   * @param {string} videoId - Video identifier
   * @param {string} format - Video format
   * @returns {Promise<string>} - Signed URL
   */
  async #generateSignedUrl(videoId, format) {
    // For now, return direct CloudFront URL
    // In production, this would generate actual signed URLs
    const fileName = this.#getVideoFileName(videoId, format);
    const url = `${this.#baseUrl}/${fileName}`;
    
    // Validate URL accessibility
    await this.#validateUrl(url);
    
    return url;
  }

  /**
   * Get video filename based on ID and format
   * @param {string} videoId - Video identifier
   * @param {string} format - Video format
   * @returns {string} - Filename
   */
  #getVideoFileName(videoId, format) {
    const formatMap = {
      'webm-vp9': `${videoId}-vp9.webm`,
      'webm-vp8': `${videoId}-vp8.webm`,
      'mp4-h264': `${videoId}.mp4`
    };
    
    return formatMap[format] || `${videoId}.mp4`;
  }

  /**
   * Validate URL accessibility
   * @param {string} url - URL to validate
   * @returns {Promise<void>}
   */
  async #validateUrl(url) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.options.timeout);
    
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        throw new Error(`URL validation failed: ${response.status}`);
      }
    } catch (error) {
      clearTimeout(timeoutId);
      throw new Error(`URL validation error: ${error.message}`);
    }
  }

  /**
   * Get optimal video format based on browser capabilities
   * @returns {string} - Optimal format string
   */
  #getOptimalFormat() {
    const video = document.createElement('video');
    
    // Check WebM VP9 support (most efficient)
    if (video.canPlayType('video/webm; codecs="vp9"') !== '') {
      return 'webm-vp9';
    }
    
    // Check WebM VP8 support
    if (video.canPlayType('video/webm; codecs="vp8"') !== '') {
      return 'webm-vp8';
    }
    
    // Fallback to MP4
    return 'mp4-h264';
  }

  /**
   * Get fallback URL for video ID
   * @param {string} videoId - Video identifier
   * @returns {string} - Local fallback URL
   */
  #getFallbackUrl(videoId) {
    // Use local fallback mappings
    if (LOCAL_FALLBACKS[videoId]) {
      return LOCAL_FALLBACKS[videoId];
    }
    
    // Generic fallback pattern
    return `./assets/video/${videoId}.mp4`;
  }

  /**
   * Check if cached entry is still valid
   * @param {Object} entry - Cache entry
   * @returns {boolean} - True if valid
   */
  #isCacheValid(entry) {
    const age = Date.now() - entry.timestamp;
    return age < this.options.cacheMaxAge;
  }

  /**
   * Clean up expired cache entries
   */
  #cleanupCache() {
    const now = Date.now();
    for (const [key, entry] of this.#signedUrlCache.entries()) {
      if (!this.#isCacheValid(entry)) {
        this.#signedUrlCache.delete(key);
      }
    }
  }

  /**
   * Retry failed operations
   * @param {Function} operation - Operation to retry
   * @param {number} attempts - Number of retry attempts
   * @returns {Promise<any>} - Operation result
   */
  async #retryOperation(operation, attempts = this.options.retryAttempts) {
    let lastError;
    
    for (let i = 0; i < attempts; i++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        
        if (i < attempts - 1) {
          // Exponential backoff
          const delay = Math.min(1000 * Math.pow(2, i), CONFIG.PERFORMANCE.MAX_RETRY_DELAY);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    
    throw lastError;
  }

  /**
   * Clean up resources
   */
  destroy() {
    this.#signedUrlCache.clear();
    this.#performanceMonitor = null;
  }
}

/**
 * Browser support detection utility
 */
export class BrowserSupport {
  static detectVideoFormats() {
    const video = document.createElement('video');
    return {
      webmVP9: video.canPlayType('video/webm; codecs="vp9"') !== '',
      webmVP8: video.canPlayType('video/webm; codecs="vp8"') !== '',
      mp4H264: video.canPlayType('video/mp4; codecs="avc1.42E01E"') !== ''
    };
  }

  static getOptimalFormat() {
    const support = this.detectVideoFormats();
    if (support.webmVP9) return 'webm-vp9';
    if (support.webmVP8) return 'webm-vp8';
    return 'mp4-h264';
  }

  static getSupportedFormats() {
    const support = this.detectVideoFormats();
    const formats = [];
    
    if (support.webmVP9) formats.push('webm-vp9');
    if (support.webmVP8) formats.push('webm-vp8');
    if (support.mp4H264) formats.push('mp4-h264');
    
    return formats;
  }
}