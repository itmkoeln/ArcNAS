import React, { createContext, useContext } from 'react';
import { ExperienceMode } from '../utils/liveHostClient';

export interface ExperienceModeContextValue {
  experienceMode: ExperienceMode;
  setExperienceMode: (mode: ExperienceMode) => void;
  isDailyMode: boolean;
}

const ExperienceModeContext = createContext<ExperienceModeContextValue>({
  experienceMode: 'daily',
  setExperienceMode: () => {},
  isDailyMode: true,
});

export const ExperienceModeProvider: React.FC<{
  mode: ExperienceMode;
  onChangeMode: (mode: ExperienceMode) => void;
  children: React.ReactNode;
}> = ({ mode, onChangeMode, children }) => (
  <ExperienceModeContext.Provider
    value={{
      experienceMode: mode,
      setExperienceMode: onChangeMode,
      isDailyMode: mode === 'daily',
    }}
  >
    {children}
  </ExperienceModeContext.Provider>
);

export function useExperienceMode(): ExperienceModeContextValue {
  return useContext(ExperienceModeContext);
}
