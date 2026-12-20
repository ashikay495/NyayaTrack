// Escape user input before using it inside a RegExp so "(" or ".*" can't break or abuse the query.
module.exports = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
