import type {WebViewProps} from 'react-native-webview';
import useThemeStyles from '@hooks/useThemeStyles';

/**
 * react-native-webview has no web implementation and only renders an error
 * message, so the web build shows the page in a frame. The other WebView props
 * have no counterpart here: the browser handles `mailto:` links itself.
 */
function WebView({source}: Pick<WebViewProps, 'source'>) {
  const styles = useThemeStyles();
  if (!source || !('uri' in source)) {
    return null;
  }

  return (
    <iframe title={source.uri} src={source.uri} style={styles.webViewFrame} />
  );
}

export default WebView;
