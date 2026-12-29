"use client";
export const registerWorker = () => navigator.serviceWorker.register(process.env.NODE_ENV === "development" ? "/sw.js?dev" : "/sw.js");
