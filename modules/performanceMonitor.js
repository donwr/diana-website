/**
 * PerformanceMonitor - Tracks video loading and transition performance
 * Monitors metrics against target thresholds and provides debugging insights
 */
import { CONFIG } from '../config/environment.js';
import { EVENTS } from '../config/constants.js';

export class PerformanceMonitor {
  #metrics = {
    videoLoadTimes: [],
    bufferHealth: [],
    transitionTimes: [],
    errorRates: [],
    cloudFrontStats: {
      hits: 0,
      misses: 0,
      errors: 0
    }
  };
  #isMonitoring = false;
  #sampleRate = CONFIG.PERFORMANCE.METRICS_SAMPLE_RATE;

  constructor(options = {}) {
    this.options = {
      targetLoadTime: CONFIG.PERFORMANCE.TARGET_LOAD_TIME,
      errorThreshold: CONFIG.PERFORMANCE.ERROR_THRESHOLD,
      sampleRate: this.#sampleRate,
      enableDetailedMetrics: true,
      ...options
    };
    
    this.#setupEventListeners();
    this.#isMonitoring = true;
  }

  /**
   * Start timing video load operation
   * @param {string} videoKey - Video identifier
   * @returns {Object} Timer object with end() method
   */
  startVideoLoadTimer(videoKey) {
    const startTime = performance.now();
    const networkStart = performance.timeOrigin + performance.now();
    
    return {
      end: (success = true, source = 'unknown') => {
        const loadTime = performance.now() - startTime;
        
        this.#recordVideoLoadTime({
          videoKey,
          loadTime,
          success,
          source, // 'cloudfront', 'local', 'fallback'
          timestamp: Date.now(),
          exceedsTarget: loadTime > this.options.targetLoadTime
        });
        
        // Emit performance event
        this.#emit(EVENTS.PERFORMANCE_METRIC, {
          type: 'videoLoad',
          videoKey,
          loadTime,
          success,
          source
        });
        
        return loadTime;
      }
    };
  }

  /**
   * Start timing video transition
   * @param {number} fromIndex - Source video index
   * @param {number} toIndex - Target video index
   * @returns {Object} Timer object with end() method
   */
  startTransitionTimer(fromIndex, toIndex) {
    const startTime = performance.now();
    
    return {
      end: (success = true) => {
        const transitionTime = performance.now() - startTime;
        
        this.#recordTransitionTime({
          fromIndex,
          toIndex,
          transitionTime,
          success,
          timestamp: Date.now()
        });
        
        this.#emit(EVENTS.PERFORMANCE_METRIC, {
          type: 'transition',
          fromIndex,
          toIndex,
          transitionTime,
          success
        });
        
        return transitionTime;
      }
    };
  }

  /**
   * Record CloudFront cache performance
   * @param {string} type - 'hit', 'miss', or 'error'
   * @param {string} videoKey - Video identifier
   */
  recordCloudFrontMetric(type, videoKey) {
    if (this.#metrics.cloudFrontStats[type] !== undefined) {
      this.#metrics.cloudFrontStats[type]++;
    }
    
    this.#emit(EVENTS.PERFORMANCE_METRIC, {
      type: 'cloudfront',
      result: type,
      videoKey,
      timestamp: Date.now()
    });
  }

  /**
   * Record buffer health status
   * @param {Object} bufferData - Buffer status information
   */
  recordBufferHealth(bufferData) {
    const healthMetric = {
      timestamp: Date.now(),
      bufferedAmount: bufferData.bufferedAmount || 0,
      bufferRatio: bufferData.bufferRatio || 0,
      nextVideoReady: bufferData.nextVideoReady || false,
      memoryUsage: this.#getMemoryUsage()
    };
    
    this.#metrics.bufferHealth.push(healthMetric);
    
    // Keep only recent buffer health data
    if (this.#metrics.bufferHealth.length > 100) {
      this.#metrics.bufferHealth = this.#metrics.bufferHealth.slice(-50);
    }
  }

  /**
   * Get current performance summary
   * @returns {Object} Performance summary with averages and alerts
   */
  getPerformanceSummary() {
    const recentLoads = this.#metrics.videoLoadTimes.slice(-10);
    const recentTransitions = this.#metrics.transitionTimes.slice(-10);
    
    return {
      videoLoading: {
        averageLoadTime: this.#calculateAverage(recentLoads, 'loadTime'),
        successRate: this.#calculateSuccessRate(recentLoads),
        slowLoads: recentLoads.filter(load => load.exceedsTarget).length,
        totalLoads: this.#metrics.videoLoadTimes.length
      },
      transitions: {
        averageTransitionTime: this.#calculateAverage(recentTransitions, 'transitionTime'),
        successRate: this.#calculateSuccessRate(recentTransitions),
        totalTransitions: this.#metrics.transitionTimes.length
      },
      cloudFront: {
        hitRate: this.#calculateCloudFrontHitRate(),
        ...this.#metrics.cloudFrontStats
      },
      alerts: this.#generateAlerts(),
      memoryUsage: this.#getMemoryUsage()
    };
  }

  /**
   * Get detailed metrics for debugging
   * @returns {Object} Detailed metrics data
   */
  getDetailedMetrics() {
    return {
      videoLoadTimes: this.#metrics.videoLoadTimes.slice(-20),
      transitionTimes: this.#metrics.transitionTimes.slice(-20),
      bufferHealth: this.#metrics.bufferHealth.slice(-10),
      cloudFrontStats: this.#metrics.cloudFrontStats,
      browserInfo: this.#getBrowserInfo(),
      memoryInfo: this.#getMemoryUsage()
    };
  }

  /**
   * Reset all metrics (useful for testing)
   */
  resetMetrics() {
    this.#metrics = {
      videoLoadTimes: [],
      bufferHealth: [],
      transitionTimes: [],
      errorRates: [],
      cloudFrontStats: {
        hits: 0,
        misses: 0,
        errors: 0
      }
    };
  }

  // Private methods

  #recordVideoLoadTime(loadData) {
    // Sample-based recording to avoid performance impact
    if (Math.random() > this.#sampleRate) return;
    
    this.#metrics.videoLoadTimes.push(loadData);
    
    // Keep only recent data
    if (this.#metrics.videoLoadTimes.length > 100) {
      this.#metrics.videoLoadTimes = this.#metrics.videoLoadTimes.slice(-50);
    }
    
    // Log slow loads
    if (loadData.exceedsTarget) {
      console.warn(`Slow video load: ${loadData.videoKey} took ${loadData.loadTime}ms (target: ${this.options.targetLoadTime}ms)`);
    }
  }

  #recordTransitionTime(transitionData) {
    this.#metrics.transitionTimes.push(transitionData);
    
    // Keep only recent data
    if (this.#metrics.transitionTimes.length > 50) {
      this.#metrics.transitionTimes = this.#metrics.transitionTimes.slice(-25);
    }
  }

  #setupEventListeners() {
    // Listen for video loading events
    window.addEventListener(EVENTS.VIDEO_LOADING, (event) => {
      const { video } = event.detail;
      // Could start additional monitoring here
    });

    // Listen for video errors to track error rates
    window.addEventListener(EVENTS.VIDEO_ERROR, (event) => {
      this.#recordError(event.detail);
    });

    // Monitor page visibility for accurate metrics
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.#pauseMonitoring();
      } else {
        this.#resumeMonitoring();
      }
    });
  }

  #recordError(errorDetail) {
    const errorMetric = {
      type: errorDetail.type,
      timestamp: Date.now(),
      videoKey: errorDetail.currentVideo?.id || 'unknown'
    };
    
    this.#metrics.errorRates.push(errorMetric);
    
    // Keep only recent errors
    if (this.#metrics.errorRates.length > 50) {
      this.#metrics.errorRates = this.#metrics.errorRates.slice(-25);
    }
  }

  #calculateAverage(array, property) {
    if (array.length === 0) return 0;
    const sum = array.reduce((acc, item) => acc + (item[property] || 0), 0);
    return Math.round(sum / array.length);
  }

  #calculateSuccessRate(array) {
    if (array.length === 0) return 1;
    const successCount = array.filter(item => item.success).length;
    return Number((successCount / array.length).toFixed(3));
  }

  #calculateCloudFrontHitRate() {
    const { hits, misses } = this.#metrics.cloudFrontStats;
    const total = hits + misses;
    return total > 0 ? Number((hits / total).toFixed(3)) : 0;
  }

  #generateAlerts() {
    const alerts = [];
    const summary = this.getPerformanceSummary();
    
    // Check load time alerts
    if (summary.videoLoading.averageLoadTime > this.options.targetLoadTime) {
      alerts.push({
        type: 'performance',
        message: `Average load time (${summary.videoLoading.averageLoadTime}ms) exceeds target (${this.options.targetLoadTime}ms)`,
        severity: 'warning'
      });
    }
    
    // Check error rate alerts
    if (summary.videoLoading.successRate < (1 - this.options.errorThreshold)) {
      alerts.push({
        type: 'reliability',
        message: `Video success rate (${(summary.videoLoading.successRate * 100).toFixed(1)}%) below threshold`,
        severity: 'error'
      });
    }
    
    // Check CloudFront performance
    if (summary.cloudFront.hitRate < 0.8 && summary.cloudFront.hits + summary.cloudFront.misses > 5) {
      alerts.push({
        type: 'caching',
        message: `CloudFront hit rate (${(summary.cloudFront.hitRate * 100).toFixed(1)}%) is low`,
        severity: 'warning'
      });
    }
    
    return alerts;
  }

  #getBrowserInfo() {
    return {
      userAgent: navigator.userAgent,
      connection: navigator.connection ? {
        effectiveType: navigator.connection.effectiveType,
        downlink: navigator.connection.downlink,
        rtt: navigator.connection.rtt
      } : null,
      deviceMemory: navigator.deviceMemory || 'unknown'
    };
  }

  #getMemoryUsage() {
    if (performance.memory) {
      return {
        used: Math.round(performance.memory.usedJSHeapSize / 1024 / 1024),
        total: Math.round(performance.memory.totalJSHeapSize / 1024 / 1024),
        limit: Math.round(performance.memory.jsHeapSizeLimit / 1024 / 1024)
      };
    }
    return null;
  }

  #pauseMonitoring() {
    this.#isMonitoring = false;
  }

  #resumeMonitoring() {
    this.#isMonitoring = true;
  }

  #emit(eventType, data) {
    window.dispatchEvent(new CustomEvent(eventType, { detail: data }));
  }

  /**
   * Clean up resources
   */
  destroy() {
    this.#isMonitoring = false;
    this.#metrics = null;
  }
}