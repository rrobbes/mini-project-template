// Tests de l'i18n : FR/EN, placeholders, parité des clés entre langues.
import { describe, it, expect } from 'vitest';
import { STRINGS, getLang, setLang, t } from '../i18n';

describe('i18n', () => {
  it('setLang/getLang font un aller-retour', () => {
    setLang('en');
    expect(getLang()).toBe('en');
    setLang('fr');
    expect(getLang()).toBe('fr');
  });

  it('les textes FR et EN sont disponibles', () => {
    setLang('fr');
    expect(t('over.replay')).toBe('REJOUER');
    expect(t('start.settings')).toBe('PARAMÈTRES');
    setLang('en');
    expect(t('over.replay')).toBe('PLAY AGAIN');
    expect(t('start.settings')).toBe('SETTINGS');
    setLang('fr');
  });

  it('les placeholders {nom} sont remplacés', () => {
    setLang('fr');
    expect(t('over.scoreLine', { score: 7, s: '12.3' })).toBe('Score : 7   ·   Survie : 12.3 s');
    setLang('en');
    expect(t('over.record', { best: 42 })).toBe('Best: 42');
    expect(t('toast.webcamFallback', { why: 'test' })).toContain('test');
    setLang('fr');
  });

  it('une clé inconnue retourne la clé elle-même', () => {
    expect(t('cle.inconnue')).toBe('cle.inconnue');
  });

  it('FR et EN ont exactement les mêmes clés', () => {
    const fr = Object.keys(STRINGS.fr).sort();
    const en = Object.keys(STRINGS.en).sort();
    expect(en).toEqual(fr);
  });
});
