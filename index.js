// Vercel Express preset scans this file for `require('express')`.
const express = require('express');

module.exports = require('./src/expressApp').createApp();