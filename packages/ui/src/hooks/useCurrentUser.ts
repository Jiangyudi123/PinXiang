import { useState, useEffect } from "react";

const STORAGE_KEY = "awf_username";

export function useCurrentUser() {
  const [username, setUsername] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY) || "";
  });

  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    // 如果没有用户名，生成一个默认名
    if (!username) {
      const defaultName = `user_${crypto.randomUUID().slice(0, 6)}`;
      setUsername(defaultName);
      localStorage.setItem(STORAGE_KEY, defaultName);
    }
    setInitialized(true);
  }, []);

  const changeUsername = (name: string) => {
    const sanitized = name.trim().replace(/[^\w\u4e00-\u9fa5-]/g, "").slice(0, 20);
    if (sanitized) {
      setUsername(sanitized);
      localStorage.setItem(STORAGE_KEY, sanitized);
    }
  };

  return { username, initialized, changeUsername };
}
