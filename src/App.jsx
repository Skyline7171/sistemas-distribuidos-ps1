import { useEffect, useState, useCallback } from 'react'
import { supabase } from './supabaseClient'
import './App.css'

const TABS = ['Listar', 'Agregar', 'Buscar']

function App() {
  const [session, setSession] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [productos, setProductos] = useState([])
  const [selectTab, setSelectTab] = useState('Listar')
  const [formProducto, setFormProducto] = useState({
    id: null,
    nombre: '',
    precio: '',
    stock: '',
    descripcion: '',
    version: null
  })
  const [productoSeleccionadoNombre, setProductoSeleccionadoNombre] = useState('')
  const [query, setQuery] = useState('')
  const [cargando, setCargando] = useState(false)
  const [mensaje, setMensaje] = useState(null)

  useEffect(() => {
    const getSession = async () => {
      const { data } = await supabase.auth.getSession()
      setSession(data.session)
    }
    getSession()

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (!session) setProductos([])
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  const showMessage = useCallback((text, type = "info") => {
    setMensaje({
      text,
      type,
      id: Date.now()
    })

    setTimeout(() => {
      setMensaje(null)
    }, 3500)
  }, [])

  const cargarProductos = useCallback(async () => {
    setCargando(true)
    const { data, error } = await supabase
      .from('productos')
      .select('*')
      .eq('activo', true)
      .order('id', { ascending: true })

    setCargando(false)
    if (error) {
      showMessage('Error cargando productos: ' + error.message, 'error')
      return
    }
    setProductos(data)
  }, [showMessage])

  useEffect(() => {
    if (session) {
      Promise.resolve().then(() => cargarProductos())
    }
  }, [session, cargarProductos])

  const login = async (event) => {
    event.preventDefault()
    setCargando(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setCargando(false)
    if (error) return showMessage('Login fallido: ' + error.message, 'error')
    showMessage('Login exitoso, cargando datos...', 'info')
    cargarProductos()
  }

  const logout = async () => {
    await supabase.auth.signOut()
    setSession(null)
    setProductos([])
    showMessage('Sesión cerrada', 'success')
  }

  const limpiarFormulario = () => {
    setFormProducto({ id: null, nombre: '', precio: '', stock: '', descripcion: '', version: null })
    setProductoSeleccionadoNombre('')
  }

  const validarProducto = ({ nombre, precio, stock }) => {
    if (!nombre.trim()) return 'Nombre es obligatorio'
    if (!(Number.isNaN(Number(nombre)))) return 'El nombre no puede ser un número'
    if (Number(precio) <= 0 || Number.isNaN(Number(precio))) return 'Precio debe ser un número mayor a 0'
    if (Number(stock) <= 0 || Number.isNaN(Number(stock))) return 'Stock debe ser un número entero mayor a 0'
    return null
  }

  const agregarProducto = async (event) => {
    event.preventDefault()
    const validacion = validarProducto(formProducto)
    if (validacion) return showMessage(validacion, 'error')

    // Verificar si ya existe un producto con ese nombre
    setCargando(true)
    const { data: productosExistentes, error: errorConsulta } = await supabase
      .from('productos')
      .select('id')
      .eq('activo', true)
      .ilike('nombre', formProducto.nombre.trim())

    if (errorConsulta) {
      setCargando(false)
      return showMessage('Error verificando nombre duplicado: ' + errorConsulta.message, 'error')
    }
    if (productosExistentes && productosExistentes.length > 0) {
      setCargando(false)
      return showMessage('Ya existe un producto activo con ese nombre. Elige un nombre diferente.', 'error')
    }

    const { error } = await supabase.from('productos').insert([{ nombre: formProducto.nombre, precio: Number(formProducto.precio), stock: Number(formProducto.stock), descripcion: formProducto.descripcion, activo: true }])
    setCargando(false)

    if (error) return showMessage('Error agregando producto: ' + error.message, 'error')

    showMessage('Producto agregado correctamente', 'success')
    limpiarFormulario()
    cargarProductos()
  }

  const seleccionarProducto = (producto) => {
    setFormProducto({ id: producto.id, nombre: producto.nombre, precio: String(producto.precio), stock: String(producto.stock), descripcion: producto.descripcion || '', version: producto.version })
    setProductoSeleccionadoNombre(producto.nombre)
    setSelectTab('Modificar')
  }

  const modificarProducto = async (event) => {
    event.preventDefault()
    if (!formProducto.id) return showMessage('Selecciona un producto de la lista para modificar.', 'error')

    const validacion = validarProducto(formProducto)
    if (validacion) return showMessage(validacion, 'error')

    // Verificar si el nombre cambió y si ya existe otro producto con ese nombre
    if (formProducto.nombre !== productoSeleccionadoNombre) {
      setCargando(true)
      const { data: productosExistentes, error: errorConsulta } = await supabase
        .from('productos')
        .select('id')
        .eq('activo', true)
        .ilike('nombre', formProducto.nombre.trim())
        .neq('id', formProducto.id)

      setCargando(false)
      if (errorConsulta) return showMessage('Error verificando nombre duplicado: ' + errorConsulta.message, 'error')
      if (productosExistentes && productosExistentes.length > 0) {
        return showMessage('Ya existe un producto activo con ese nombre. Elige un nombre diferente.', 'error')
      }
    }

    setCargando(true)
    const { data, error } = await supabase
      .from('productos')
      .update({ nombre: formProducto.nombre, precio: Number(formProducto.precio), stock: Number(formProducto.stock), descripcion: formProducto.descripcion, version: formProducto.version + 1, updated_at: new Date().toISOString() })
      .eq('id', formProducto.id)
      .eq('version', formProducto.version)
      .select('id')

    setCargando(false)

    if (error) return showMessage('Error modificando producto: ' + error.message, 'error')
    if (!data || data.length === 0) return showMessage('Conflicto de concurrencia: producto actualizado por otro usuario.', 'error')

    showMessage('Producto modificado con éxito', 'success')
    setSelectTab('Listar')
    limpiarFormulario()
    cargarProductos()
  }

  const darDeBaja = async (producto) => {
    if (!window.confirm(`¿Deseas dar de baja el producto ${producto.nombre}?`)) return

    setCargando(true)
    const { error } = await supabase
      .from('productos')
      .update({ activo: false, updated_at: new Date().toISOString(), version: producto.version + 1 })
      .eq('id', producto.id)
      .eq('version', producto.version)

    setCargando(false)
    if (error) return showMessage('Error al dar de baja: ' + error.message, 'error')

    showMessage('Producto dado de baja', 'success')
    cargarProductos()
  }

  const buscarProductos = async (event) => {
    event.preventDefault()
    setCargando(true)
    let queryBuilder = supabase.from('productos').select('*').eq('activo', true).order('id', { ascending: true })

    if (query.trim()) queryBuilder = queryBuilder.ilike('nombre', `%${query.trim()}%`)

    const { data, error } = await queryBuilder
    setCargando(false)
    if (error) return showMessage('Error al buscar productos: ' + error.message, 'error')

    setProductos(data)
  }

  if (!session) {
    return (
      <main className="app dark">
        <section className="login-card">
          <h1>Login Admin</h1>

          <form onSubmit={login} className="form">
            <div className="input-group">
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={cargando}
              />
            </div>

            <div className="input-group">
              <label>Contraseña</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={cargando}
              />
            </div>

            <button type="submit" className="primary" disabled={cargando}>
              {cargando ? 'Autenticando...' : 'Iniciar sesión'}
            </button>
          </form>

          {mensaje && (
            <div className={`toast ${mensaje.type}`}>
              {mensaje.text}
            </div>
          )}
        </section>
      </main>
    )
  }

  return (
    <main className="app dark">
      <header className="header-cards">
      <h1>ADMIN - Gestión de Productos</h1>

      <div className="card user-card">
        <span>{session.user.email}</span>
        <button className="secondary" onClick={logout}>Salir</button>
      </div>
    </header>

      <nav className="menu">
        {TABS.map((tab) => (
          <button key={tab} className={selectTab === tab ? 'active' : ''} type="button" onClick={() => setSelectTab(tab)}>
            {tab}
          </button>
        ))}
      </nav>

      <section className="content">
        {mensaje && (
          <div className={`toast ${mensaje.type}`}>
            {mensaje.text}
          </div>
        )}

        {selectTab === 'Listar' && (
          <section className="card">
            <h2>Productos</h2>
            {cargando ? (
              <p>Cargando...</p>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Nombre</th>
                      <th>Precio</th>
                      <th>Stock</th>
                      <th>Activo</th>
                      <th>Version</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productos.length === 0 ? (
                      <tr>
                        <td colSpan="7">No hay productos registrados</td>
                      </tr>
                    ) : (
                      productos.map((p) => (
                        <tr key={p.id}>
                          <td>{p.id}</td>
                          <td>{p.nombre}</td>
                          <td>{Number(p.precio).toFixed(2)}</td>
                          <td>{p.stock}</td>
                          <td>{p.activo ? 'Sí' : 'No'}</td>
                          <td>{p.version}</td>
                          <td className="actions">
                            <button type="button" onClick={() => seleccionarProducto(p)}>Editar</button>
                            <button type="button" onClick={() => darDeBaja(p)} disabled={!p.activo}>Baja</button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {selectTab === 'Agregar' && (
          <section className="card">
            <h2>Agregar producto</h2>
            <form onSubmit={agregarProducto} className="form">
              <label>
                Nombre
                <input type="text" value={formProducto.nombre} onChange={(e) => setFormProducto({ ...formProducto, nombre: e.target.value })} required />
              </label>
              <label>
                Precio
                <input type="number" min="1" step="0.01" value={formProducto.precio} onChange={(e) => setFormProducto({ ...formProducto, precio: e.target.value })} required />
              </label>
              <label>
                Stock
                <input type="number" min="1" value={formProducto.stock} onChange={(e) => setFormProducto({ ...formProducto, stock: e.target.value })} required />
              </label>
              <label>
                Descripción
                <textarea value={formProducto.descripcion} onChange={(e) => setFormProducto({ ...formProducto, descripcion: e.target.value })} />
              </label>
              <button className="primary" type="submit" disabled={cargando}>{cargando ? 'Guardando...' : 'Agregar'}</button>
            </form>
          </section>
        )}

        {selectTab === 'Modificar' && (
          <section className="card">
            <h2>Modificando el producto: {productoSeleccionadoNombre}</h2>
            <form onSubmit={modificarProducto} className="form">
              <label>
                Nombre
                <input value={formProducto.nombre} onChange={(e) => setFormProducto({ ...formProducto, nombre: e.target.value })} required />
              </label>
              <label>
                Precio
                <input type="number" min="0" step="0.01" value={formProducto.precio} onChange={(e) => setFormProducto({ ...formProducto, precio: e.target.value })} required />
              </label>
              <label>
                Stock
                <input type="number" min="0" value={formProducto.stock} onChange={(e) => setFormProducto({ ...formProducto, stock: e.target.value })} required />
              </label>
              <label>
                Descripción
                <textarea value={formProducto.descripcion} onChange={(e) => setFormProducto({ ...formProducto, descripcion: e.target.value })} />
              </label>
              <div className="actions-form">
                <button className="primary" type="submit" disabled={cargando || !formProducto.id}>{cargando ? 'Actualizando...' : 'Actualizar'}</button>
                <button className="secondary" type="button" onClick={limpiarFormulario} disabled={cargando}>Limpiar</button>
              </div>
            </form>
          </section>
        )}

        {selectTab === 'Buscar' && (
          <section className="card">
            <h2>Buscar producto</h2>
            <form onSubmit={buscarProductos} className="form-inline">
              <input placeholder="Nombre" value={query} onChange={(e) => setQuery(e.target.value)} />
              <button className="primary" type="submit" disabled={cargando}>{cargando ? 'Buscando...' : 'Buscar'}</button>
              <button className="secondary" type="button" onClick={cargarProductos} disabled={cargando}>Limpiar</button>
            </form>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Nombre</th>
                    <th>Precio</th>
                    <th>Stock</th>
                    <th>Activo</th>
                  </tr>
                </thead>
                <tbody>
                  {productos.length === 0 ? (
                    <tr><td colSpan="5">Sin resultados</td></tr>
                  ) : (
                    productos.map((p) => (
                      <tr key={p.id}>
                        <td>{p.id}</td>
                        <td>{p.nombre}</td>
                        <td>{Number(p.precio).toFixed(2)}</td>
                        <td>{p.stock}</td>
                        <td>{p.activo ? 'Sí' : 'No'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </section>
    </main>
  )
}

export default App