import '@fontsource/poppins/latin-900.css';
import '@fontsource/poppins/latin-800.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-400.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/app.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
