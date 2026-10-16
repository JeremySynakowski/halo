package main

import (
	"encoding/base64"
	"errors"
	"strings"
)

func protectFallback(plain string) string {
	return "b64:" + base64.StdEncoding.EncodeToString([]byte(plain))
}

func unprotectFallback(enc string) (string, error) {
	if !strings.HasPrefix(enc, "b64:") {
		return "", errors.New("format de jeton inconnu")
	}
	b, err := base64.StdEncoding.DecodeString(enc[4:])
	return string(b), err
}
