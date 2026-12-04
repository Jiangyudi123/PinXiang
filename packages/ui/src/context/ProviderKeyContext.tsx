import React, { createContext, useContext, useState, useCallback } from 'react';

export interface ProviderKeyState {
  [providerId: string]: {
    apiKey: string;
    baseUrl: string;
  };
}

export interface ProviderKeyContextValue {
  providerKeys: ProviderKeyState;
  setProviderKey: (providerId: string, key: string, baseUrl?: string) => void;
  getProviderKey: (providerId: string) => { apiKey: string; baseUrl: string };
}

const ProviderKeyContext = createContext<ProviderKeyContextValue>({
  providerKeys: {},
  setProviderKey: () => {},
  getProviderKey: () => ({ apiKey: '', baseUrl: '' }),
});

export const ProviderKeyManagerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [providerKeys, setProviderKeys] = useState<ProviderKeyState>({});
  
  const setProviderKey = useCallback((providerId: string, apiKey: string, baseUrl?: string) => {
    setProviderKeys(prev => ({
      ...prev,
      [providerId]: {
        apiKey,
        baseUrl: baseUrl || prev[providerId]?.baseUrl || '',
      }
    }));
  }, []);
  
  const getProviderKey = useCallback((providerId: string) => {
    return providerKeys[providerId] || { apiKey: '', baseUrl: '' };
  }, [providerKeys]);
  
  return (
    <ProviderKeyContext.Provider value={{ providerKeys, setProviderKey, getProviderKey }}>
      {children}
    </ProviderKeyContext.Provider>
  );
};

export const useProviderKeyProvider = () => useContext(ProviderKeyContext);
export const useProviderKeys = () => useContext(ProviderKeyContext);
