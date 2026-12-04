const express = require('express');
const { createApp } = require('./src/expressApp');

const app = express();
app.use(createApp());

module.exports = app;
