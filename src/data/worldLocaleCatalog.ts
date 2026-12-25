export interface AutocompleteOption {
  value: string;
  label: string;
  sublabel?: string;
  meta?: string;
  keywords?: string;
}

export interface WorldLanguageEntry {
  locale: string;
  langCode: string;
  nameDe: string;
  nameEn: string;
  nativeName: string;
  region: string;
  /** Strictly true ONLY for German ('de') and English ('en'); all others are machine-translated */
  verified: boolean;
  rtl?: boolean;
  uiLang: string;
  defaultKeymap: string;
  defaultTimezone: string;
}

export interface WorldKeymapEntry {
  code: string;
  name: string;
  scheme: string;
  region: string;
  keywords?: string;
}

export interface ArchUiLanguageMeta {
  code: string;
  shortCode: string;
  nameDe: string;
  nameEn: string;
  nativeName: string;
  region: string;
  defaultLocale: string;
  defaultKeymap: string;
  defaultTimezone: string;
  verified: boolean;
  rtl: boolean;
}

export const VERIFIED_UI_LANGUAGE_CODES = new Set<string>(['de', 'en']);

export function isVerifiedUiLanguage(langCode: string): boolean {
  const base = String(langCode || '').toLowerCase().split(/[-_]/)[0];
  return VERIFIED_UI_LANGUAGE_CODES.has(base);
}

type LangTuple = [
  locale: string,
  langCode: string,
  nameDe: string,
  nameEn: string,
  nativeName: string,
  region: string,
  defaultKeymap: string,
  defaultTimezone: string,
  rtl?: boolean,
];

// Vollständiger Katalog der von Arch Linux (/etc/locale.gen, glibc UTF-8) unterstützten Sprachen & Locales.
// Hinweis: Nur Deutsch ('de') und Englisch ('en') sind manuell verifiziert und nicht automatisch übersetzt.
const ARCH_LOCALE_TUPLES: LangTuple[] = [
  // === MANUELL VERIFIZIERT (DE & EN) ===
  ['de_DE.UTF-8', 'de', 'Deutsch (Deutschland)', 'German (Germany)', 'Deutsch', 'Europa', 'de-latin1', 'Europe/Berlin'],
  ['de_AT.UTF-8', 'de', 'Deutsch (Österreich)', 'German (Austria)', 'Deutsch (Österreich)', 'Europa', 'de-latin1', 'Europe/Vienna'],
  ['de_CH.UTF-8', 'de', 'Deutsch (Schweiz)', 'German (Switzerland)', 'Deutsch (Schweiz)', 'Europa', 'sg-latin1', 'Europe/Zurich'],
  ['de_LU.UTF-8', 'de', 'Deutsch (Luxemburg)', 'German (Luxembourg)', 'Deutsch (Luxemburg)', 'Europa', 'de-latin1', 'Europe/Luxembourg'],
  ['de_BE.UTF-8', 'de', 'Deutsch (Belgien)', 'German (Belgium)', 'Deutsch (Belgien)', 'Europa', 'be-latin1', 'Europe/Brussels'],
  ['de_LI.UTF-8', 'de', 'Deutsch (Liechtenstein)', 'German (Liechtenstein)', 'Deutsch (Liechtenstein)', 'Europa', 'sg-latin1', 'Europe/Vaduz'],
  ['en_US.UTF-8', 'en', 'Englisch (USA)', 'English (United States)', 'English (United States)', 'Nordamerika', 'us', 'America/New_York'],
  ['en_GB.UTF-8', 'en', 'Englisch (Vereinigtes Königreich)', 'English (United Kingdom)', 'English (United Kingdom)', 'Europa', 'uk', 'Europe/London'],
  ['en_AU.UTF-8', 'en', 'Englisch (Australien)', 'English (Australia)', 'English (Australia)', 'Ozeanien', 'us', 'Australia/Sydney'],
  ['en_CA.UTF-8', 'en', 'Englisch (Kanada)', 'English (Canada)', 'English (Canada)', 'Nordamerika', 'us', 'America/Toronto'],
  ['en_IE.UTF-8', 'en', 'Englisch (Irland)', 'English (Ireland)', 'English (Ireland)', 'Europa', 'ie', 'Europe/Dublin'],
  ['en_NZ.UTF-8', 'en', 'Englisch (Neuseeland)', 'English (New Zealand)', 'English (New Zealand)', 'Ozeanien', 'us', 'Pacific/Auckland'],
  ['en_SG.UTF-8', 'en', 'Englisch (Singapur)', 'English (Singapore)', 'English (Singapore)', 'Asien', 'us', 'Asia/Singapore'],
  ['en_ZA.UTF-8', 'en', 'Englisch (Südafrika)', 'English (South Africa)', 'English (South Africa)', 'Afrika', 'us', 'Africa/Johannesburg'],
  ['en_IN.UTF-8', 'en', 'Englisch (Indien)', 'English (India)', 'English (India)', 'Asien', 'us', 'Asia/Kolkata'],
  ['en_HK.UTF-8', 'en', 'Englisch (Hongkong)', 'English (Hong Kong)', 'English (Hong Kong)', 'Asien', 'us', 'Asia/Hong_Kong'],
  ['en_PH.UTF-8', 'en', 'Englisch (Philippinen)', 'English (Philippines)', 'English (Philippines)', 'Asien', 'us', 'Asia/Manila'],

  // === ALLE WEITEREN ARCH LINUX SPRACHEN (AUTOMATISCH ÜBERSETZT) ===
  ['fr_FR.UTF-8', 'fr', 'Französisch (Frankreich)', 'French (France)', 'Français (France)', 'Europa', 'fr-latin9', 'Europe/Paris'],
  ['fr_CH.UTF-8', 'fr', 'Französisch (Schweiz)', 'French (Switzerland)', 'Français (Suisse)', 'Europa', 'fr_CH-latin1', 'Europe/Zurich'],
  ['fr_BE.UTF-8', 'fr', 'Französisch (Belgien)', 'French (Belgium)', 'Français (Belgique)', 'Europa', 'be-latin1', 'Europe/Brussels'],
  ['fr_CA.UTF-8', 'fr', 'Französisch (Kanada)', 'French (Canada)', 'Français (Canada)', 'Nordamerika', 'cf', 'America/Toronto'],
  ['fr_LU.UTF-8', 'fr', 'Französisch (Luxemburg)', 'French (Luxembourg)', 'Français (Luxembourg)', 'Europa', 'fr-latin9', 'Europe/Luxembourg'],
  ['it_IT.UTF-8', 'it', 'Italienisch (Italien)', 'Italian (Italy)', 'Italiano (Italia)', 'Europa', 'it', 'Europe/Rome'],
  ['it_CH.UTF-8', 'it', 'Italienisch (Schweiz)', 'Italian (Switzerland)', 'Italiano (Svizzera)', 'Europa', 'sg-latin1', 'Europe/Zurich'],
  ['es_ES.UTF-8', 'es', 'Spanisch (Spanien)', 'Spanish (Spain)', 'Español (España)', 'Europa', 'es', 'Europe/Madrid'],
  ['es_MX.UTF-8', 'es', 'Spanisch (Mexiko)', 'Spanish (Mexico)', 'Español (México)', 'Nordamerika', 'la-latin1', 'America/Mexico_City'],
  ['es_AR.UTF-8', 'es', 'Spanisch (Argentinien)', 'Spanish (Argentina)', 'Español (Argentina)', 'Südamerika', 'la-latin1', 'America/Argentina/Buenos_Aires'],
  ['es_CO.UTF-8', 'es', 'Spanisch (Kolumbien)', 'Spanish (Colombia)', 'Español (Colombia)', 'Südamerika', 'la-latin1', 'America/Bogota'],
  ['es_CL.UTF-8', 'es', 'Spanisch (Chile)', 'Spanish (Chile)', 'Español (Chile)', 'Südamerika', 'la-latin1', 'America/Santiago'],
  ['es_PE.UTF-8', 'es', 'Spanisch (Peru)', 'Spanish (Peru)', 'Español (Perú)', 'Südamerika', 'la-latin1', 'America/Lima'],
  ['pt_PT.UTF-8', 'pt', 'Portugiesisch (Portugal)', 'Portuguese (Portugal)', 'Português (Portugal)', 'Europa', 'pt-latin1', 'Europe/Lisbon'],
  ['pt_BR.UTF-8', 'pt', 'Portugiesisch (Brasilien)', 'Portuguese (Brazil)', 'Português (Brasil)', 'Südamerika', 'br-abnt2', 'America/Sao_Paulo'],
  ['nl_NL.UTF-8', 'nl', 'Niederländisch (Niederlande)', 'Dutch (Netherlands)', 'Nederlands (Nederland)', 'Europa', 'nl', 'Europe/Amsterdam'],
  ['nl_BE.UTF-8', 'nl', 'Niederländisch (Belgien)', 'Dutch (Belgium)', 'Nederlands (België)', 'Europa', 'be-latin1', 'Europe/Brussels'],
  ['pl_PL.UTF-8', 'pl', 'Polnisch (Polen)', 'Polish (Poland)', 'Polski (Polska)', 'Europa', 'pl', 'Europe/Warsaw'],
  ['cs_CZ.UTF-8', 'cs', 'Tschechisch (Tschechien)', 'Czech (Czechia)', 'Čeština (Česko)', 'Europa', 'cz-lat2', 'Europe/Prague'],
  ['sk_SK.UTF-8', 'sk', 'Slowakisch (Slowakei)', 'Slovak (Slovakia)', 'Slovenčina (Slovensko)', 'Europa', 'sk-qwertz', 'Europe/Bratislava'],
  ['hu_HU.UTF-8', 'hu', 'Ungarisch (Ungarn)', 'Hungarian (Hungary)', 'Magyar (Magyarország)', 'Europa', 'hu', 'Europe/Budapest'],
  ['sv_SE.UTF-8', 'sv', 'Schwedisch (Schweden)', 'Swedish (Sweden)', 'Svenska (Sverige)', 'Europa', 'sv-latin1', 'Europe/Stockholm'],
  ['sv_FI.UTF-8', 'sv', 'Schwedisch (Finnland)', 'Swedish (Finland)', 'Svenska (Finland)', 'Europa', 'fi', 'Europe/Helsinki'],
  ['da_DK.UTF-8', 'da', 'Dänisch (Dänemark)', 'Danish (Denmark)', 'Dansk (Danmark)', 'Europa', 'dk-latin1', 'Europe/Copenhagen'],
  ['nb_NO.UTF-8', 'nb', 'Norwegisch Bokmål', 'Norwegian Bokmål', 'Norsk bokmål', 'Europa', 'no-latin1', 'Europe/Oslo'],
  ['nn_NO.UTF-8', 'nn', 'Norwegisch Nynorsk', 'Norwegian Nynorsk', 'Norsk nynorsk', 'Europa', 'no-latin1', 'Europe/Oslo'],
  ['fi_FI.UTF-8', 'fi', 'Finnisch (Finnland)', 'Finnish (Finland)', 'Suomi (Suomi)', 'Europa', 'fi', 'Europe/Helsinki'],
  ['is_IS.UTF-8', 'is', 'Isländisch (Island)', 'Icelandic (Iceland)', 'Íslenska (Ísland)', 'Europa', 'is-latin1', 'Atlantic/Reykjavik'],
  ['fo_FO.UTF-8', 'fo', 'Färöisch', 'Faroese', 'Føroyskt', 'Europa', 'dk-latin1', 'Atlantic/Faroe'],
  ['se_NO.UTF-8', 'se', 'Nordsamisch', 'Northern Sami', 'Davvisámegiella', 'Europa', 'no-latin1', 'Europe/Oslo'],
  ['kl_GL.UTF-8', 'kl', 'Grönländisch', 'Greenlandic', 'Kalaallisut', 'Nordamerika', 'dk-latin1', 'America/Nuuk'],
  ['ro_RO.UTF-8', 'ro', 'Rumänisch (Rumänien)', 'Romanian (Romania)', 'Română (România)', 'Europa', 'ro', 'Europe/Bucharest'],
  ['bg_BG.UTF-8', 'bg', 'Bulgarisch (Bulgarien)', 'Bulgarian (Bulgaria)', 'Български (България)', 'Europa', 'bg_bds-utf8', 'Europe/Sofia'],
  ['hr_HR.UTF-8', 'hr', 'Kroatisch (Kroatien)', 'Croatian (Croatia)', 'Hrvatski (Hrvatska)', 'Europa', 'croat', 'Europe/Zagreb'],
  ['sl_SI.UTF-8', 'sl', 'Slowenisch (Slowenien)', 'Slovenian (Slovenia)', 'Slovenščina (Slovenija)', 'Europa', 'slovene', 'Europe/Ljubljana'],
  ['sr_RS.UTF-8', 'sr', 'Serbisch (Serbien)', 'Serbian (Serbia)', 'Српски (Србија)', 'Europa', 'sr-cy', 'Europe/Belgrade'],
  ['bs_BA.UTF-8', 'bs', 'Bosnisch', 'Bosnian', 'Bosanski', 'Europa', 'croat', 'Europe/Sarajevo'],
  ['mk_MK.UTF-8', 'mk', 'Mazedonisch', 'Macedonian', 'Македонски', 'Europa', 'mk-utf', 'Europe/Skopje'],
  ['sq_AL.UTF-8', 'sq', 'Albanisch', 'Albanian', 'Shqip', 'Europa', 'al', 'Europe/Tirane'],
  ['el_GR.UTF-8', 'el', 'Griechisch (Griechenland)', 'Greek (Greece)', 'Ελληνικά (Ελλάδα)', 'Europa', 'gr', 'Europe/Athens'],
  ['tr_TR.UTF-8', 'tr', 'Türkisch (Türkei)', 'Turkish (Turkey)', 'Türkçe (Türkiye)', 'Europa / Asien', 'trq', 'Europe/Istanbul'],
  ['uk_UA.UTF-8', 'uk', 'Ukrainisch (Ukraine)', 'Ukrainian (Ukraine)', 'Українська (Україна)', 'Europa', 'ua-utf', 'Europe/Kyiv'],
  ['ru_RU.UTF-8', 'ru', 'Russisch (Russland)', 'Russian (Russia)', 'Русский (Россия)', 'Europa / Asien', 'ru', 'Europe/Moscow'],
  ['be_BY.UTF-8', 'be', 'Belarussisch', 'Belarusian', 'Беларуская', 'Europa', 'by', 'Europe/Minsk'],
  ['et_EE.UTF-8', 'et', 'Estnisch (Estland)', 'Estonian (Estonia)', 'Eesti (Eesti)', 'Europa', 'et', 'Europe/Tallinn'],
  ['lv_LV.UTF-8', 'lv', 'Lettisch (Lettland)', 'Latvian (Latvia)', 'Latviešu (Latvija)', 'Europa', 'lv', 'Europe/Riga'],
  ['lt_LT.UTF-8', 'lt', 'Litauisch (Litauen)', 'Lithuanian (Lithuania)', 'Lietuvių (Lietuva)', 'Europa', 'lt', 'Europe/Vilnius'],
  ['ca_ES.UTF-8', 'ca', 'Katalanisch', 'Catalan', 'Català', 'Europa', 'es', 'Europe/Madrid'],
  ['eu_ES.UTF-8', 'eu', 'Baskisch', 'Basque', 'Euskara', 'Europa', 'es', 'Europe/Madrid'],
  ['gl_ES.UTF-8', 'gl', 'Galicisch', 'Galician', 'Galego', 'Europa', 'es', 'Europe/Madrid'],
  ['ast_ES.UTF-8', 'ast', 'Asturisch', 'Asturian', 'Asturianu', 'Europa', 'es', 'Europe/Madrid'],
  ['an_ES.UTF-8', 'an', 'Aragonesisch', 'Aragonese', 'Aragonés', 'Europa', 'es', 'Europe/Madrid'],
  ['oc_FR.UTF-8', 'oc', 'Okzitanisch', 'Occitan', 'Occitan', 'Europa', 'fr-latin9', 'Europe/Paris'],
  ['br_FR.UTF-8', 'br', 'Bretonisch', 'Breton', 'Brezhoneg', 'Europa', 'fr-latin9', 'Europe/Paris'],
  ['ga_IE.UTF-8', 'ga', 'Irisch', 'Irish', 'Gaeilge', 'Europa', 'ie', 'Europe/Dublin'],
  ['gd_GB.UTF-8', 'gd', 'Schottisch-Gälisch', 'Scottish Gaelic', 'Gàidhlig', 'Europa', 'uk', 'Europe/London'],
  ['cy_GB.UTF-8', 'cy', 'Walisisch', 'Welsh', 'Cymraeg', 'Europa', 'uk', 'Europe/London'],
  ['kw_GB.UTF-8', 'kw', 'Kornisch', 'Cornish', 'Kernewek', 'Europa', 'uk', 'Europe/London'],
  ['gv_GB.UTF-8', 'gv', 'Manx', 'Manx', 'Gaelg', 'Europa', 'uk', 'Europe/Isle_of_Man'],
  ['lb_LU.UTF-8', 'lb', 'Luxemburgisch', 'Luxembourgish', 'Lëtzebuergesch', 'Europa', 'de-latin1', 'Europe/Luxembourg'],
  ['fy_NL.UTF-8', 'fy', 'Westfriesisch', 'Western Frisian', 'Frysk', 'Europa', 'nl', 'Europe/Amsterdam'],
  ['mt_MT.UTF-8', 'mt', 'Maltesisch', 'Maltese', 'Malti', 'Europa', 'mt', 'Europe/Malta'],
  ['wa_BE.UTF-8', 'wa', 'Wallonisch', 'Walloon', 'Walon', 'Europa', 'be-latin1', 'Europe/Brussels'],
  ['sc_IT.UTF-8', 'sc', 'Sardisch', 'Sardinian', 'Sardu', 'Europa', 'it', 'Europe/Rome'],
  ['fur_IT.UTF-8', 'fur', 'Furlanisch', 'Friulian', 'Furlan', 'Europa', 'it', 'Europe/Rome'],
  ['hsb_DE.UTF-8', 'hsb', 'Obersorbisch', 'Upper Sorbian', 'Hornjoserbšćina', 'Europa', 'de-latin1', 'Europe/Berlin'],
  ['csb_PL.UTF-8', 'csb', 'Kaschubisch', 'Kashubian', 'Kaszëbsczi', 'Europa', 'pl', 'Europe/Warsaw'],
  ['szl_PL.UTF-8', 'szl', 'Schlesisch', 'Silesian', 'Ślōnski', 'Europa', 'pl', 'Europe/Warsaw'],
  ['ka_GE.UTF-8', 'ka', 'Georgisch', 'Georgian', 'ქართული', 'Kaukasus', 'ge', 'Asia/Tbilisi'],
  ['hy_AM.UTF-8', 'hy', 'Armenisch', 'Armenian', 'Հայերեն', 'Kaukasus', 'am', 'Asia/Yerevan'],
  ['az_AZ.UTF-8', 'az', 'Aserbaidschanisch', 'Azerbaijani', 'Azərbaycan dili', 'Kaukasus / Asien', 'az', 'Asia/Baku'],
  ['kk_KZ.UTF-8', 'kk', 'Kasachisch', 'Kazakh', 'Қазақ тілі', 'Asien', 'kk', 'Asia/Almaty'],
  ['ky_KG.UTF-8', 'ky', 'Kirgisisch', 'Kyrgyz', 'Кыргызча', 'Asien', 'ru', 'Asia/Bishkek'],
  ['uz_UZ.UTF-8', 'uz', 'Usbekisch', 'Uzbek', 'Oʻzbekcha', 'Asien', 'us', 'Asia/Tashkent'],
  ['tk_TM.UTF-8', 'tk', 'Turkmenisch', 'Turkmen', 'Türkmençe', 'Asien', 'us', 'Asia/Ashgabat'],
  ['tg_TJ.UTF-8', 'tg', 'Tadschikisch', 'Tajik', 'Тоҷикӣ', 'Asien', 'ru', 'Asia/Dushanbe'],
  ['tt_RU.UTF-8', 'tt', 'Tatarisch', 'Tatar', 'Татарча', 'Europa / Asien', 'ru', 'Europe/Moscow'],
  ['mn_MN.UTF-8', 'mn', 'Mongolisch', 'Mongolian', 'Монгол хэл', 'Asien', 'us', 'Asia/Ulaanbaatar'],
  ['ja_JP.UTF-8', 'ja', 'Japanisch (Japan)', 'Japanese (Japan)', '日本語 (日本)', 'Asien', 'jp106', 'Asia/Tokyo'],
  ['ko_KR.UTF-8', 'ko', 'Koreanisch (Südkorea)', 'Korean (South Korea)', '한국어 (대한민국)', 'Asien', 'us', 'Asia/Seoul'],
  ['zh_CN.UTF-8', 'zh', 'Chinesisch Vereinfacht (China)', 'Chinese Simplified', '简体中文 (中国)', 'Asien', 'us', 'Asia/Shanghai'],
  ['zh_TW.UTF-8', 'zh-TW', 'Chinesisch Traditionell (Taiwan)', 'Chinese Traditional (Taiwan)', '繁體中文 (台灣)', 'Asien', 'us', 'Asia/Taipei'],
  ['zh_HK.UTF-8', 'zh-TW', 'Chinesisch (Hongkong)', 'Chinese (Hong Kong)', '繁體中文 (香港)', 'Asien', 'us', 'Asia/Hong_Kong'],
  ['zh_SG.UTF-8', 'zh', 'Chinesisch (Singapur)', 'Chinese (Singapore)', '简体中文 (新加坡)', 'Asien', 'us', 'Asia/Singapore'],
  ['yue_HK.UTF-8', 'yue', 'Kantonesisch', 'Cantonese', '粵語', 'Asien', 'us', 'Asia/Hong_Kong'],
  ['hi_IN.UTF-8', 'hi', 'Hindi (Indien)', 'Hindi (India)', 'हिन्दी (भारत)', 'Asien', 'us', 'Asia/Kolkata'],
  ['bn_IN.UTF-8', 'bn', 'Bengalisch (Indien)', 'Bengali (India)', 'বাংলা (ভারত)', 'Asien', 'us', 'Asia/Kolkata'],
  ['bn_BD.UTF-8', 'bn', 'Bengalisch (Bangladesch)', 'Bengali (Bangladesh)', 'বাংলা (বাংলাদেশ)', 'Asien', 'us', 'Asia/Dhaka'],
  ['pa_IN.UTF-8', 'pa', 'Panjabi', 'Punjabi', 'ਪੰਜਾਬੀ', 'Asien', 'us', 'Asia/Kolkata'],
  ['gu_IN.UTF-8', 'gu', 'Gujarati', 'Gujarati', 'ગુજરાતી', 'Asien', 'us', 'Asia/Kolkata'],
  ['mr_IN.UTF-8', 'mr', 'Marathi', 'Marathi', 'मराठी', 'Asien', 'us', 'Asia/Kolkata'],
  ['ta_IN.UTF-8', 'ta', 'Tamil', 'Tamil', 'தமிழ்', 'Asien', 'us', 'Asia/Kolkata'],
  ['te_IN.UTF-8', 'te', 'Telugu', 'Telugu', 'తెలుగు', 'Asien', 'us', 'Asia/Kolkata'],
  ['kn_IN.UTF-8', 'kn', 'Kannada', 'Kannada', 'ಕನ್ನಡ', 'Asien', 'us', 'Asia/Kolkata'],
  ['ml_IN.UTF-8', 'ml', 'Malayalam', 'Malayalam', 'മലയാളം', 'Asien', 'us', 'Asia/Kolkata'],
  ['or_IN.UTF-8', 'or', 'Odia', 'Odia', 'ଓଡ଼ିଆ', 'Asien', 'us', 'Asia/Kolkata'],
  ['as_IN.UTF-8', 'as', 'Assamesisch', 'Assamese', 'অসমীয়া', 'Asien', 'us', 'Asia/Kolkata'],
  ['ne_NP.UTF-8', 'ne', 'Nepali', 'Nepali', 'नेपाली', 'Asien', 'us', 'Asia/Kathmandu'],
  ['si_LK.UTF-8', 'si', 'Singhalesisch', 'Sinhala', 'සිංහල', 'Asien', 'us', 'Asia/Colombo'],
  ['bo_CN.UTF-8', 'bo', 'Tibetisch', 'Tibetan', 'བོད་སྐད', 'Asien', 'us', 'Asia/Shanghai'],
  ['dz_BT.UTF-8', 'dz', 'Dzongkha', 'Dzongkha', 'རྫོང་ཁ', 'Asien', 'us', 'Asia/Thimphu'],
  ['my_MM.UTF-8', 'my', 'Birmanisch', 'Burmese', 'မြန်မာဘာသာ', 'Asien', 'us', 'Asia/Yangon'],
  ['km_KH.UTF-8', 'km', 'Khmer', 'Khmer', 'ភាសាខ្មែរ', 'Asien', 'us', 'Asia/Phnom_Penh'],
  ['lo_LA.UTF-8', 'lo', 'Laotisch', 'Lao', 'ພາສາລາວ', 'Asien', 'us', 'Asia/Vientiane'],
  ['th_TH.UTF-8', 'th', 'Thailändisch (Thailand)', 'Thai (Thailand)', 'ไทย (ประเทศไทย)', 'Asien', 'us', 'Asia/Bangkok'],
  ['vi_VN.UTF-8', 'vi', 'Vietnamesisch (Vietnam)', 'Vietnamese (Vietnam)', 'Tiếng Việt (Việt Nam)', 'Asien', 'us', 'Asia/Ho_Chi_Minh'],
  ['id_ID.UTF-8', 'id', 'Indonesisch', 'Indonesian', 'Bahasa Indonesia', 'Asien', 'us', 'Asia/Jakarta'],
  ['ms_MY.UTF-8', 'ms', 'Malaiisch', 'Malay', 'Bahasa Melayu', 'Asien', 'us', 'Asia/Kuala_Lumpur'],
  ['tl_PH.UTF-8', 'tl', 'Tagalog / Filipino', 'Tagalog / Filipino', 'Wikang Tagalog', 'Asien', 'us', 'Asia/Manila'],
  ['ar_SA.UTF-8', 'ar', 'Arabisch (Saudi-Arabien)', 'Arabic (Saudi Arabia)', 'العربية (السعودية)', 'Naher Osten', 'ar', 'Asia/Riyadh', true],
  ['ar_AE.UTF-8', 'ar', 'Arabisch (VAE)', 'Arabic (UAE)', 'العربية (الإمارات)', 'Naher Osten', 'ar', 'Asia/Dubai', true],
  ['ar_EG.UTF-8', 'ar', 'Arabisch (Ägypten)', 'Arabic (Egypt)', 'العربية (مصر)', 'Afrika', 'ar', 'Africa/Cairo', true],
  ['ar_MA.UTF-8', 'ar', 'Arabisch (Marokko)', 'Arabic (Morocco)', 'العربية (المغرب)', 'Afrika', 'ar', 'Africa/Casablanca', true],
  ['he_IL.UTF-8', 'he', 'Hebräisch (Israel)', 'Hebrew (Israel)', 'עברית (ישראל)', 'Naher Osten', 'il', 'Asia/Jerusalem', true],
  ['fa_IR.UTF-8', 'fa', 'Persisch (Iran)', 'Persian / Farsi', 'فارسی (ایران)', 'Asien', 'fa', 'Asia/Tehran', true],
  ['ur_PK.UTF-8', 'ur', 'Urdu (Pakistan)', 'Urdu (Pakistan)', 'اردو (پاکستان)', 'Asien', 'us', 'Asia/Karachi', true],
  ['ps_AF.UTF-8', 'ps', 'Paschtu', 'Pashto', 'پښتو', 'Asien', 'us', 'Asia/Kabul', true],
  ['ku_TR.UTF-8', 'ku', 'Kurdisch (Kurmandschi)', 'Kurdish', 'Kurdî', 'Naher Osten', 'trq', 'Europe/Istanbul'],
  ['ckb_IQ.UTF-8', 'ckb', 'Kurdisch (Sorani)', 'Central Kurdish (Sorani)', 'کوردیی ناوەندی', 'Naher Osten', 'ar', 'Asia/Baghdad', true],
  ['yi_US.UTF-8', 'yi', 'Jiddisch', 'Yiddish', 'ייִדיש', 'International', 'us', 'UTC', true],
  ['ug_CN.UTF-8', 'ug', 'Uigurisch', 'Uyghur', 'ئۇيغۇرچە', 'Asien', 'us', 'Asia/Urumqi', true],
  ['sd_IN.UTF-8', 'sd', 'Sindhi', 'Sindhi', 'سنڌي', 'Asien', 'us', 'Asia/Karachi', true],
  ['dv_MV.UTF-8', 'dv', 'Dhivehi', 'Divehi', 'ދިވެހި', 'Asien', 'us', 'Indian/Maldives', true],
  ['af_ZA.UTF-8', 'af', 'Afrikaans', 'Afrikaans', 'Afrikaans', 'Afrika', 'us', 'Africa/Johannesburg'],
  ['sw_KE.UTF-8', 'sw', 'Swahili', 'Swahili', 'Kiswahili', 'Afrika', 'us', 'Africa/Nairobi'],
  ['am_ET.UTF-8', 'am', 'Amharisch', 'Amharic', 'አማርኛ', 'Afrika', 'us', 'Africa/Addis_Ababa'],
  ['ti_ET.UTF-8', 'ti', 'Tigrinya', 'Tigrinya', 'ትግርኛ', 'Afrika', 'us', 'Africa/Addis_Ababa'],
  ['so_SO.UTF-8', 'so', 'Somali', 'Somali', 'Soomaali', 'Afrika', 'us', 'Africa/Mogadishu'],
  ['om_ET.UTF-8', 'om', 'Oromo', 'Oromo', 'Afaan Oromoo', 'Afrika', 'us', 'Africa/Addis_Ababa'],
  ['ha_NG.UTF-8', 'ha', 'Hausa', 'Hausa', 'Hausa', 'Afrika', 'us', 'Africa/Lagos'],
  ['ig_NG.UTF-8', 'ig', 'Igbo', 'Igbo', 'Asụsụ Igbo', 'Afrika', 'us', 'Africa/Lagos'],
  ['yo_NG.UTF-8', 'yo', 'Yoruba', 'Yoruba', 'Èdè Yorùbá', 'Afrika', 'us', 'Africa/Lagos'],
  ['zu_ZA.UTF-8', 'zu', 'Zulu', 'Zulu', 'isiZulu', 'Afrika', 'us', 'Africa/Johannesburg'],
  ['xh_ZA.UTF-8', 'xh', 'Xhosa', 'Xhosa', 'isiXhosa', 'Afrika', 'us', 'Africa/Johannesburg'],
  ['st_ZA.UTF-8', 'st', 'Süd-Sotho', 'Southern Sotho', 'Sesotho', 'Afrika', 'us', 'Africa/Johannesburg'],
  ['tn_ZA.UTF-8', 'tn', 'Setswana', 'Tswana', 'Setswana', 'Afrika', 'us', 'Africa/Johannesburg'],
  ['rw_RW.UTF-8', 'rw', 'Kinyarwanda', 'Kinyarwanda', 'Ikinyarwanda', 'Afrika', 'us', 'Africa/Kigali'],
  ['mg_MG.UTF-8', 'mg', 'Malagasy', 'Malagasy', 'Malagasy', 'Afrika', 'fr-latin9', 'Indian/Antananarivo'],
  ['wo_SN.UTF-8', 'wo', 'Wolof', 'Wolof', 'Wolof', 'Afrika', 'fr-latin9', 'Africa/Dakar'],
  ['lg_UG.UTF-8', 'lg', 'Luganda', 'Ganda', 'Luganda', 'Afrika', 'us', 'Africa/Kampala'],
  ['mi_NZ.UTF-8', 'mi', 'Māori', 'Maori', 'Te Reo Māori', 'Ozeanien', 'us', 'Pacific/Auckland'],
  ['iu_CA.UTF-8', 'iu', 'Inuktitut', 'Inuktitut', 'ᐃᓄᒃᑎᑐᑦ', 'Nordamerika', 'us', 'America/Iqaluit'],
  ['eo.UTF-8', 'eo', 'Esperanto (International)', 'Esperanto', 'Esperanto', 'International', 'us', 'UTC'],
  ['ia_FR.UTF-8', 'ia', 'Interlingua', 'Interlingua', 'Interlingua', 'International', 'us', 'UTC'],
  ['C.UTF-8', 'C', 'POSIX / C (UTF-8 Minimal)', 'POSIX C.UTF-8', 'POSIX C.UTF-8', 'System', 'us', 'UTC'],
];

export const WORLD_LANGUAGES: WorldLanguageEntry[] = ARCH_LOCALE_TUPLES.map(
  ([locale, langCode, nameDe, nameEn, nativeName, region, defaultKeymap, defaultTimezone, rtl]) => ({
    locale,
    langCode,
    nameDe,
    nameEn,
    nativeName,
    region,
    verified: VERIFIED_UI_LANGUAGE_CODES.has(langCode),
    rtl: Boolean(rtl),
    uiLang: langCode,
    defaultKeymap,
    defaultTimezone,
  })
);

let cachedArchUiLanguages: ArchUiLanguageMeta[] | null = null;

export function getArchUiLanguages(): ArchUiLanguageMeta[] {
  if (cachedArchUiLanguages) return cachedArchUiLanguages;
  const seen = new Set<string>();
  const out: ArchUiLanguageMeta[] = [];
  for (const entry of WORLD_LANGUAGES) {
    if (seen.has(entry.langCode)) continue;
    seen.add(entry.langCode);
    const cleanNameDe = entry.nameDe.replace(/\s*\([^)]*\)$/, '').trim();
    const cleanNameEn = entry.nameEn.replace(/\s*\([^)]*\)$/, '').trim();
    const cleanNative =
      entry.langCode === 'de'
        ? 'Deutsch'
        : entry.langCode === 'en'
        ? 'English'
        : entry.langCode === 'zh'
        ? '简体中文'
        : entry.langCode === 'zh-TW'
        ? '繁體中文'
        : entry.nativeName.replace(/\s*\([^)]*\)$/, '').trim();
    out.push({
      code: entry.langCode,
      shortCode: entry.langCode.toUpperCase(),
      nameDe: cleanNameDe,
      nameEn: cleanNameEn,
      nativeName: cleanNative,
      region: entry.region,
      defaultLocale: entry.locale,
      defaultKeymap: entry.defaultKeymap,
      defaultTimezone: entry.defaultTimezone,
      verified: entry.verified,
      rtl: Boolean(entry.rtl),
    });
  }
  cachedArchUiLanguages = out;
  return out;
}

export function getArchUiLanguageOptions(): AutocompleteOption[] {
  return getArchUiLanguages().map((item) => ({
    value: item.code,
    label: `${item.nativeName} — ${item.nameDe}`,
    sublabel: item.verified
      ? `Manuell verifiziert · ${item.defaultLocale} · ${item.defaultKeymap}`
      : `Automatisch übersetzt · ${item.defaultLocale} · ${item.defaultKeymap}`,
    meta: item.shortCode,
    keywords: `${item.code} ${item.shortCode} ${item.nativeName} ${item.nameDe} ${item.nameEn} ${item.region} ${item.defaultLocale} ${item.verified ? 'verified verifiziert' : 'auto machine automatisch'}`,
  }));
}

// Umfassender Katalog realer Arch Linux kbd Konsolen-Tastaturlayouts & Eingabeschemata
export const WORLD_KEYMAPS: WorldKeymapEntry[] = [
  { code: 'de-latin1', name: 'Deutsch (Deutschland)', scheme: 'QWERTZ', region: 'DACH', keywords: 'german deutschland standard qwertz umlaute' },
  { code: 'de-latin1-nodeadkeys', name: 'Deutsch (ohne Akzenttasten / No Dead Keys)', scheme: 'QWERTZ', region: 'DACH', keywords: 'german nodeadkeys programmierer' },
  { code: 'de', name: 'Deutsch (Klassisch)', scheme: 'QWERTZ', region: 'DACH', keywords: 'german classic' },
  { code: 'neo', name: 'Deutsch NEO 2 (Ergonomisch)', scheme: 'NEO2', region: 'DACH', keywords: 'ergonomisch neo2 deutsch' },
  { code: 'bone', name: 'Deutsch Bone (Ergonomisch)', scheme: 'BONE', region: 'DACH', keywords: 'ergonomisch bone' },
  { code: 'sg-latin1', name: 'Deutsch (Schweiz)', scheme: 'QWERTZ', region: 'DACH', keywords: 'swiss schweiz ch' },
  { code: 'de_CH-latin1', name: 'Deutsch (Schweiz · Latin1)', scheme: 'QWERTZ', region: 'DACH', keywords: 'swiss schweiz ch' },
  { code: 'fr_CH-latin1', name: 'Französisch (Schweiz)', scheme: 'QWERTZ', region: 'DACH', keywords: 'swiss french suisse ch' },
  { code: 'mac-de-ext', name: 'Deutsch (Apple Mac Erweitert)', scheme: 'QWERTZ · Mac', region: 'DACH', keywords: 'apple macbook macos' },
  { code: 'us', name: 'Englisch (US Standard)', scheme: 'QWERTY', region: 'Nordamerika', keywords: 'english american usa standard' },
  { code: 'us-acentos', name: 'Englisch (US International mit Akzenten)', scheme: 'QWERTY · Intl', region: 'Nordamerika', keywords: 'us international deadkeys eurkey' },
  { code: 'dvorak', name: 'Englisch (US Dvorak)', scheme: 'Dvorak', region: 'Ergonomisch', keywords: 'dvorak ergonomic' },
  { code: 'dvorak-programmer', name: 'Dvorak Programmer', scheme: 'Dvorak · Dev', region: 'Ergonomisch', keywords: 'dvorak programmer coding' },
  { code: 'colemak', name: 'Colemak (Ergonomisch)', scheme: 'Colemak', region: 'Ergonomisch', keywords: 'colemak ergonomic' },
  { code: 'workman', name: 'Workman (Ergonomisch)', scheme: 'Workman', region: 'Ergonomisch', keywords: 'workman ergonomic' },
  { code: 'mac-us', name: 'Englisch (Apple Mac US)', scheme: 'QWERTY · Mac', region: 'Nordamerika', keywords: 'apple macbook us' },
  { code: 'uk', name: 'Englisch (Vereinigtes Königreich)', scheme: 'QWERTY · UK', region: 'Europa', keywords: 'british england gb uk' },
  { code: 'ie', name: 'Englisch (Irland)', scheme: 'QWERTY', region: 'Europa', keywords: 'ireland irland gaelic' },
  { code: 'fr-latin9', name: 'Französisch (Frankreich · Latin9/Euro)', scheme: 'AZERTY', region: 'Europa', keywords: 'france azerty euro' },
  { code: 'fr-latin1', name: 'Französisch (Frankreich · Latin1)', scheme: 'AZERTY', region: 'Europa', keywords: 'france azerty' },
  { code: 'fr-bepo-latin9', name: 'Französisch BÉPO (Ergonomisch)', scheme: 'BÉPO', region: 'Ergonomisch', keywords: 'bepo ergonomic french' },
  { code: 'be-latin1', name: 'Belgisch (AZERTY)', scheme: 'AZERTY', region: 'Europa', keywords: 'belgium belgien' },
  { code: 'cf', name: 'Französisch (Kanada · Québec)', scheme: 'QWERTY · CA', region: 'Nordamerika', keywords: 'canada quebec french' },
  { code: 'it', name: 'Italienisch (Standard)', scheme: 'QWERTY', region: 'Europa', keywords: 'italy italia' },
  { code: 'it2', name: 'Italienisch (Variante 2)', scheme: 'QWERTY', region: 'Europa', keywords: 'italy italia' },
  { code: 'es', name: 'Spanisch (Spanien)', scheme: 'QWERTY', region: 'Europa', keywords: 'spain espanol spanien' },
  { code: 'la-latin1', name: 'Spanisch (Lateinamerika)', scheme: 'QWERTY · LatAm', region: 'Amerika', keywords: 'latin america mexiko argentinien' },
  { code: 'pt-latin1', name: 'Portugiesisch (Portugal)', scheme: 'QWERTY', region: 'Europa', keywords: 'portugal portugues' },
  { code: 'br-abnt2', name: 'Portugiesisch (Brasilien ABNT2)', scheme: 'QWERTY · ABNT2', region: 'Südamerika', keywords: 'brazil brasilien abnt2' },
  { code: 'nl', name: 'Niederländisch (Niederlande)', scheme: 'QWERTY', region: 'Europa', keywords: 'netherlands holland dutch' },
  { code: 'nl2', name: 'Niederländisch (Variante 2)', scheme: 'QWERTY', region: 'Europa', keywords: 'netherlands dutch' },
  { code: 'pl', name: 'Polnisch (Programmierer / Standard)', scheme: 'QWERTY · PL', region: 'Europa', keywords: 'poland polen polski' },
  { code: 'pl2', name: 'Polnisch (QWERTZ)', scheme: 'QWERTZ', region: 'Europa', keywords: 'poland polen qwertz' },
  { code: 'cz-lat2', name: 'Tschechisch (QWERTZ)', scheme: 'QWERTZ', region: 'Europa', keywords: 'czech tschechien' },
  { code: 'cz-us-qwertz', name: 'Tschechisch / US Umschaltbar', scheme: 'QWERTZ / US', region: 'Europa', keywords: 'czech us' },
  { code: 'sk-qwertz', name: 'Slowakisch (QWERTZ)', scheme: 'QWERTZ', region: 'Europa', keywords: 'slovakia slowakei' },
  { code: 'sk-qwerty', name: 'Slowakisch (QWERTY)', scheme: 'QWERTY', region: 'Europa', keywords: 'slovakia slowakei' },
  { code: 'hu', name: 'Ungarisch (Standard)', scheme: 'QWERTZ', region: 'Europa', keywords: 'hungary ungarn magyar' },
  { code: 'hu101', name: 'Ungarisch (101-Tasten QWERTY)', scheme: 'QWERTY', region: 'Europa', keywords: 'hungary ungarn' },
  { code: 'sv-latin1', name: 'Schwedisch (Schweden)', scheme: 'QWERTY · Nord', region: 'Europa', keywords: 'sweden schweden svenska' },
  { code: 'dk-latin1', name: 'Dänisch (Dänemark)', scheme: 'QWERTY · Nord', region: 'Europa', keywords: 'denmark dänemark dansk' },
  { code: 'no-latin1', name: 'Norwegisch (Norwegen)', scheme: 'QWERTY · Nord', region: 'Europa', keywords: 'norway norwegen norsk' },
  { code: 'fi', name: 'Finnisch (Finnland)', scheme: 'QWERTY · Nord', region: 'Europa', keywords: 'finland finnland suomi' },
  { code: 'is-latin1', name: 'Isländisch (Island)', scheme: 'QWERTY · Nord', region: 'Europa', keywords: 'iceland island' },
  { code: 'ro', name: 'Rumänisch (Standard)', scheme: 'QWERTY', region: 'Europa', keywords: 'romania rumänien' },
  { code: 'ro_std', name: 'Rumänisch (Komma/Akzente)', scheme: 'QWERTY', region: 'Europa', keywords: 'romania rumänien' },
  { code: 'croat', name: 'Kroatisch / Bosnisch', scheme: 'QWERTZ', region: 'Europa', keywords: 'croatia kroatien hrvatski bosnian' },
  { code: 'slovene', name: 'Slowenisch (Slowenien)', scheme: 'QWERTZ', region: 'Europa', keywords: 'slovenia slowenien' },
  { code: 'sr-cy', name: 'Serbisch (Kyrillisch)', scheme: 'Kyrillisch', region: 'Europa', keywords: 'serbia serbien' },
  { code: 'sr-latin', name: 'Serbisch (Lateinisch)', scheme: 'QWERTZ', region: 'Europa', keywords: 'serbia latin' },
  { code: 'al', name: 'Albanisch (Albanien)', scheme: 'QWERTZ', region: 'Europa', keywords: 'albania shqip' },
  { code: 'mt', name: 'Maltesisch (Malta)', scheme: 'QWERTY', region: 'Europa', keywords: 'malta maltese' },
  { code: 'bg_bds-utf8', name: 'Bulgarisch (BDS UTF-8)', scheme: 'Kyrillisch · BDS', region: 'Europa', keywords: 'bulgaria bulgarien' },
  { code: 'bg_pho-utf8', name: 'Bulgarisch (Phonetisch UTF-8)', scheme: 'Kyrillisch · Phon', region: 'Europa', keywords: 'bulgaria phonetic' },
  { code: 'gr', name: 'Griechisch (Standard)', scheme: 'Griechisch', region: 'Europa', keywords: 'greece griechenland ellinika' },
  { code: 'trq', name: 'Türkisch (Q-Layout)', scheme: 'QWERTY · TR-Q', region: 'Europa / Asien', keywords: 'turkey türkei turkce' },
  { code: 'trf', name: 'Türkisch (F-Layout)', scheme: 'FGĞIOD · TR-F', region: 'Europa / Asien', keywords: 'turkey türkei f-layout' },
  { code: 'ua-utf', name: 'Ukrainisch (UTF-8)', scheme: 'Kyrillisch · UA', region: 'Europa', keywords: 'ukraine ukrainisch' },
  { code: 'ru', name: 'Russisch (Standard)', scheme: 'Kyrillisch · RU', region: 'Europa / Asien', keywords: 'russia russland' },
  { code: 'ruwin_alt_sh-UTF-8', name: 'Russisch (Windows Alt+Shift UTF-8)', scheme: 'Kyrillisch · Win', region: 'Europa / Asien', keywords: 'russia windows' },
  { code: 'et', name: 'Estnisch (Estland)', scheme: 'QWERTY', region: 'Europa', keywords: 'estonia estland' },
  { code: 'et-nodeadkeys', name: 'Estnisch (No Dead Keys)', scheme: 'QWERTY', region: 'Europa', keywords: 'estonia nodeadkeys' },
  { code: 'lv', name: 'Lettisch (Lettland)', scheme: 'QWERTY', region: 'Europa', keywords: 'latvia lettland' },
  { code: 'lt', name: 'Litauisch (Litauen)', scheme: 'QWERTY', region: 'Europa', keywords: 'lithuania litauen' },
  { code: 'jp106', name: 'Japanisch (JIS 106/109)', scheme: 'JIS · JP106', region: 'Asien', keywords: 'japan japanese jis' },
  { code: 'il', name: 'Hebräisch (Israel)', scheme: 'Hebräisch', region: 'Naher Osten', keywords: 'israel hebrew hebräisch' },
  { code: 'ar', name: 'Arabisch (Standard)', scheme: 'Arabisch', region: 'Naher Osten', keywords: 'arabic arabisch rtl' },
  { code: 'fa', name: 'Persisch / Farsi', scheme: 'Persisch', region: 'Asien', keywords: 'persian farsi iran rtl' },
  { code: 'ge', name: 'Georgisch (Standard)', scheme: 'Georgisch', region: 'Kaukasus', keywords: 'georgia georgian kartuli' },
  { code: 'am', name: 'Armenisch (Standard)', scheme: 'Armenisch', region: 'Kaukasus', keywords: 'armenia armenian hayeren' },
  { code: 'az', name: 'Aserbaidschanisch', scheme: 'QWERTY · AZ', region: 'Kaukasus', keywords: 'azerbaijan' },
  { code: 'mk-utf', name: 'Mazedonisch (UTF-8)', scheme: 'Kyrillisch', region: 'Europa', keywords: 'macedonia' },
  { code: 'by', name: 'Belarussisch', scheme: 'Kyrillisch', region: 'Europa', keywords: 'belarus' },
  { code: 'kk', name: 'Kasachisch', scheme: 'Kyrillisch', region: 'Asien', keywords: 'kazakhstan' },
];

const FALLBACK_IANA_TIMEZONES: string[] = [
  'UTC',
  'Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/London', 'Europe/Dublin',
  'Europe/Paris', 'Europe/Brussels', 'Europe/Amsterdam', 'Europe/Luxembourg', 'Europe/Madrid',
  'Europe/Lisbon', 'Europe/Rome', 'Europe/Warsaw', 'Europe/Prague', 'Europe/Bratislava',
  'Europe/Budapest', 'Europe/Stockholm', 'Europe/Oslo', 'Europe/Copenhagen', 'Europe/Helsinki',
  'Europe/Athens', 'Europe/Bucharest', 'Europe/Sofia', 'Europe/Zagreb', 'Europe/Ljubljana',
  'Europe/Belgrade', 'Europe/Istanbul', 'Europe/Kyiv', 'Europe/Moscow', 'Europe/Tallinn',
  'Europe/Riga', 'Europe/Vilnius', 'Atlantic/Reykjavik', 'Atlantic/Canary', 'Atlantic/Azores',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix',
  'America/Anchorage', 'Pacific/Honolulu', 'America/Toronto', 'America/Vancouver', 'America/Halifax',
  'America/Mexico_City', 'America/Bogota', 'America/Lima', 'America/Santiago', 'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires', 'America/Caracas', 'America/Montevideo',
  'Asia/Dubai', 'Asia/Riyadh', 'Asia/Jerusalem', 'Asia/Tehran', 'Asia/Karachi', 'Asia/Kolkata',
  'Asia/Dhaka', 'Asia/Bangkok', 'Asia/Ho_Chi_Minh', 'Asia/Jakarta', 'Asia/Singapore',
  'Asia/Kuala_Lumpur', 'Asia/Manila', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei',
  'Asia/Seoul', 'Asia/Tokyo', 'Asia/Almaty', 'Asia/Tashkent', 'Asia/Yekaterinburg', 'Asia/Vladivostok',
  'Australia/Perth', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Brisbane',
  'Australia/Sydney', 'Australia/Melbourne', 'Australia/Hobart',
  'Pacific/Auckland', 'Pacific/Fiji', 'Pacific/Guam', 'Pacific/Tahiti',
  'Africa/Cairo', 'Africa/Johannesburg', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Casablanca',
  'Africa/Algiers', 'Africa/Tunis', 'Africa/Addis_Ababa', 'Africa/Accra',
];

const REGION_DE: Record<string, string> = {
  Europe: 'Europa',
  America: 'Amerika',
  Asia: 'Asien',
  Africa: 'Afrika',
  Australia: 'Australien',
  Pacific: 'Pazifik',
  Atlantic: 'Atlantik',
  Indian: 'Indischer Ozean',
  Antarctica: 'Antarktis',
  Arctic: 'Arktis',
  Etc: 'System / Etc',
  UTC: 'Weltzeit',
};

function computeUtcOffset(timeZone: string): string {
  if (timeZone === 'UTC' || timeZone === 'Etc/UTC' || timeZone === 'Etc/GMT') {
    return 'UTC+00:00';
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date());
    const raw = parts.find((p) => p.type === 'timeZoneName')?.value || '';
    if (raw === 'GMT' || raw === 'UTC') return 'UTC+00:00';
    const match = raw.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (match) {
      const sign = match[1];
      const hh = match[2].padStart(2, '0');
      const mm = (match[3] || '00').padStart(2, '0');
      return `UTC${sign}${hh}:${mm}`;
    }
    return raw.replace('GMT', 'UTC') || 'UTC';
  } catch {
    return 'UTC';
  }
}

let cachedTimezoneOptions: AutocompleteOption[] | null = null;

export function getWorldTimezoneOptions(): AutocompleteOption[] {
  if (cachedTimezoneOptions) return cachedTimezoneOptions;

  let tzList: string[];
  try {
    const intlObj = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    const nativeList = typeof intlObj.supportedValuesOf === 'function' ? intlObj.supportedValuesOf('timeZone') : [];
    tzList = nativeList.length > 50 ? Array.from(new Set(['UTC', ...nativeList])) : FALLBACK_IANA_TIMEZONES;
  } catch {
    tzList = FALLBACK_IANA_TIMEZONES;
  }

  const pinned = ['Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'UTC', 'Europe/London', 'America/New_York', 'Asia/Tokyo'];
  const pinnedSet = new Set(pinned);
  const rest = tzList.filter((tz) => !pinnedSet.has(tz)).sort((a, b) => a.localeCompare(b));
  const ordered = [...pinned.filter((p) => tzList.includes(p) || p === 'UTC'), ...rest];

  cachedTimezoneOptions = ordered.map((tz) => {
    const segs = tz.split('/');
    const regionKey = segs[0] || 'UTC';
    const regionDe = REGION_DE[regionKey] || regionKey;
    const city = segs.slice(1).join(' / ').replace(/_/g, ' ') || 'Koordinierte Weltzeit';
    const offset = computeUtcOffset(tz);
    return {
      value: tz,
      label: tz,
      sublabel: `${regionDe} · ${city}`,
      meta: offset,
      keywords: `${tz} ${regionDe} ${city} ${offset} ${tz.replace(/_/g, ' ')}`,
    };
  });

  return cachedTimezoneOptions;
}

export function getWorldLanguageOptions(): AutocompleteOption[] {
  return WORLD_LANGUAGES.map((l) => ({
    value: l.locale,
    label: l.nameDe,
    sublabel: `${l.nativeName} · ${l.region}${l.verified ? ' · Verifiziert' : ' · Auto-Übersetzung'}`,
    meta: l.locale,
    keywords: `${l.locale} ${l.langCode} ${l.nameDe} ${l.nameEn} ${l.nativeName} ${l.region} ${l.verified ? 'verified verifiziert' : 'auto'}`,
  }));
}

export function getWorldKeymapOptions(): AutocompleteOption[] {
  return WORLD_KEYMAPS.map((k) => ({
    value: k.code,
    label: k.name,
    sublabel: `${k.scheme} · ${k.region}`,
    meta: k.code,
    keywords: `${k.code} ${k.name} ${k.scheme} ${k.region} ${k.keywords || ''}`,
  }));
}
