function setAdminMenu(req, res, next) {
  res.locals.enlaces = [
    ['dashboard', '/admin/dashboard', 'Tablero'],
    ['labores', '/admin/labores', 'Labores'],
    ['prospectos', '/admin/prospectos', 'Prospectos'],
    ['clientes', '/admin/clientes', 'Clientes'],
    ['servicios', '/admin/servicios', 'Servicios'],
    ['usuarios', '/admin/usuarios', 'Usuarios'],
    ['reportes', '/admin/reportes', 'Reportes']
  ];
  next();
}

module.exports = setAdminMenu;
