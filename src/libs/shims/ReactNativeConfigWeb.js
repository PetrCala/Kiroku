/* global __REACT_WEB_CONFIG__ */

// react-native-config has no web build, so webpack aliases it to this file.
// `DefinePlugin` swaps the global for the parsed .env file at build time.
module.exports = __REACT_WEB_CONFIG__;
