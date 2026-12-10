// eslint-disable-next-line no-restricted-imports -- the one place that wraps it
import {Alert as AlertRN} from 'react-native';
import type Alert from './types';

const alert: Alert = AlertRN.alert;

export default alert;
