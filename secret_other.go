//go:build !windows

package main

// Hors Windows (développement uniquement) : pas de DPAPI, le jeton est seulement encodé.
func protect(plain string) (string, error) { return protectFallback(plain), nil }

func unprotect(enc string) (string, error) { return unprotectFallback(enc) }
