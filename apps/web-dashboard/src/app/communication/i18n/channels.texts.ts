import { AreaT, TextArea } from '../../core/i18n/i18n';
import { channelsEs } from './channels.es';

export type ChannelsT = AreaT<typeof channelsEs>;

export const CHANNELS_TEXTS: TextArea<typeof channelsEs> = {
  name: 'channels',
  es: channelsEs,
  en: () => import('./channels.en').then((m) => m.channelsEn),
};
